/**
 * 인물선점 — 출연작 쇼츠 조회가 막 늘기 시작한 배우 (최근 7일 vs 그 전 7일, 한국어 채널 쇼츠).
 *
 * 「들어갈까」 판정은 출연작 조회가 아니라 이름을 건 쇼츠(제목·태그에 이름)로 낸다 — 한 작품이 크게 뜨면 출연자 넷이 같은 숫자를 나눠 갖기 때문.
 * 출연작은 뜨는데 이름을 건 채널이 적은 사람이 선점 자리다. 이름을 건 쇼츠가 한 편도 없는 사람(성우·해외 조연)은 뒤로 보낸다.
 *
 * 옛날 장면 — 업로드가 끊긴 채널의 100만+ 영상(PastHit) 중 제목에 이름이 나온 것. 지금 화제일 때 원래 날짜를 살려 다시 꺼내 쓸 거리.
 *
 * 계산이 무거워(28일 영상 · 과거 영상 전체 제목) 매시간 작업에서 5시간마다 한 번 하고, 화면은 저장본을 읽는다.
 */

import { prisma } from '@/lib/db';
import { KO_TITLE_RATIO } from './lang';
import { OFFICIAL_PACKS, toEntryStats, type EntryRow } from './entry';
import type { PersonCredit } from './match';
import { entryVerdict, HIT_VIEWS, type EntryVerdict } from './verdict';

const H = 3_600_000;
const KEY = 'radar:persons:v1';
const TOP = 40;

export type PastScene = { id: string; title: string; views: number; publishedAt: string; channel: string | null; isShorts: boolean };

export type PersonRow = {
  id: number;
  name: string;
  profilePath: string | null;
  recentViews: number;
  prevViews: number;
  recentShorts: number;
  /** 지난주 대비 % (지난주 0 이면 null) */
  growth: number | null;
  works: { id: string; title: string; views: number }[];
  /** 감시 채널에 아직 쇼츠가 없는 출연작 — 선점 후보 */
  open: { title: string; year: string | null; category: string }[];
  /** 최근 7일 제목·태그에 이름이 나온 쇼츠 수 · 채널 수 (공식 채널 빼고) */
  named: { shorts: number; channels: number };
  entry: EntryVerdict;
  /** 옛날 100만+ 영상 — 전체 수와 조회 많은 몇 개 */
  past: { total: number; items: PastScene[] };
};

export async function getPersons(o: { force?: boolean } = {}): Promise<PersonRow[]> {
  if (!o.force) {
    const c = await prisma.trendCache.findUnique({ where: { key: KEY } }).catch(() => null);
    if (c && Date.now() - c.fetchedAt.getTime() < 12 * H) return (c.payload as unknown as { rows: PersonRow[] }).rows;
  }
  const rows = await computePersons();
  await prisma.trendCache
    .upsert({ where: { key: KEY }, create: { key: KEY, payload: { rows } as object }, update: { payload: { rows } as object, fetchedAt: new Date() } })
    .catch(() => {});
  return rows;
}

async function computePersons(): Promise<PersonRow[]> {
  const rows = await prisma.$queryRaw<
    (EntryRow & { pid: number; name: string; recent: bigint | null; prev: bigint | null; shorts: number; everNamed: number; works: { id: string; title: string; views: number }[] | null })[]
  >`
    WITH cw AS MATERIALIZED (
      SELECT (c->>'id')::int AS pid, c->>'name' AS name, w.id AS wid, w.title
      FROM "RadarWork" w CROSS JOIN LATERAL jsonb_array_elements(w.cast) c
      WHERE (c->>'order')::int < 4 AND length(replace(c->>'name', ' ', '')) >= 2
    ), vv AS MATERIALIZED (
      SELECT v."workId" AS wid, v.views, v."channelId", f.name = ANY(${OFFICIAL_PACKS}::text[]) AS official,
        v."publishedAt" > NOW() - INTERVAL '7 days' AS d7, v."publishedAt" > NOW() - INTERVAL '14 days' AS d14,
        v."publishedAt" <= NOW() - INTERVAL '1 day' AS settled,
        replace(v.title || ' ' || array_to_string(v.tags, ' ') || ' ' || array_to_string(v."descTags", ' '), ' ', '') AS words
      FROM "RadarVideo" v JOIN "Channel" c ON c.id = v."channelId" JOIN "Folder" f ON f.id = c."folderId"
      WHERE v."workId" IS NOT NULL AND v."publishedAt" > NOW() - INTERVAL '28 days' AND COALESCE(v."isShorts", true)
        AND (c."displayName" ~ '[가-힣]' OR c."koRatio" >= ${KO_TITLE_RATIO})
    ), cv AS MATERIALIZED (
      SELECT cw.pid, cw.name, cw.wid, cw.title, vv.views, vv."channelId", vv.official, vv.d7, vv.d14, vv.settled,
        strpos(vv.words, replace(cw.name, ' ', '')) > 0 AS named
      FROM cw JOIN vv USING (wid)
    ), pw AS (
      SELECT pid, wid, title, SUM(views) AS v FROM cv WHERE d7 GROUP BY 1, 2, 3
    ), top AS (
      SELECT pid, MIN(name) AS name,
        SUM(views) FILTER (WHERE d7) AS recent,
        SUM(views) FILTER (WHERE d14 AND NOT d7) AS prev,
        COUNT(*) FILTER (WHERE d7)::int AS shorts,
        COUNT(*) FILTER (WHERE named)::int AS "everNamed",
        COUNT(*) FILTER (WHERE named AND d7)::int AS n7,
        COUNT(DISTINCT "channelId") FILTER (WHERE named AND d7 AND NOT official)::int AS ch7,
        COUNT(DISTINCT "channelId") FILTER (WHERE named AND d7 AND views >= ${HIT_VIEWS}::int)::int AS hit7,
        COUNT(DISTINCT "channelId") FILTER (WHERE named AND d14 AND views >= ${HIT_VIEWS}::int)::int AS hit14,
        COUNT(*) FILTER (WHERE named AND d14 AND settled)::int AS n14,
        COUNT(DISTINCT "channelId") FILTER (WHERE named AND d14 AND settled)::int AS ch14,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY views) FILTER (WHERE named AND d14 AND settled)::float8 AS median,
        COUNT(*) FILTER (WHERE named AND NOT d7)::int AS older
      FROM cv GROUP BY pid
      HAVING SUM(views) FILTER (WHERE d7) > 0
      ORDER BY (COUNT(*) FILTER (WHERE named) > 0) DESC, recent DESC
      LIMIT ${TOP}::int
    )
    SELECT top.*, (SELECT jsonb_agg(jsonb_build_object('id', pw.wid, 'title', pw.title, 'views', pw.v) ORDER BY pw.v DESC) FROM pw WHERE pw.pid = top.pid) AS works
    FROM top ORDER BY ("everNamed" > 0) DESC, recent DESC`;
  if (!rows.length) return [];
  const persons = new Map((await prisma.radarPerson.findMany({ where: { id: { in: rows.map((r) => r.pid) } } })).map((p) => [p.id, p]));
  const creditsOf = (pid: number) => (persons.get(pid)?.credits as unknown as PersonCredit[]) ?? [];
  const creditIds = [...new Set(rows.flatMap((r) => creditsOf(r.pid).map((c) => c.workId)))];
  const covered = new Set(
    creditIds.length
      ? (await prisma.$queryRaw<{ id: string }[]>`
          SELECT x.id FROM unnest(${creditIds}::text[]) AS x(id) WHERE EXISTS (SELECT 1 FROM "RadarVideo" v WHERE v."workId" = x.id)`).map((r) => r.id)
      : []
  );
  const past = await pastScenes(rows.map((r) => ({ id: r.pid, name: r.name })));
  return rows.map((r) => {
    const recent = Number(r.recent ?? 0);
    const prev = Number(r.prev ?? 0);
    return {
      id: r.pid,
      name: r.name,
      profilePath: persons.get(r.pid)?.profilePath ?? null,
      recentViews: recent,
      prevViews: prev,
      recentShorts: r.shorts,
      growth: prev > 0 ? Math.round(((recent - prev) / prev) * 100) : null,
      works: (r.works ?? []).slice(0, 4),
      open: creditsOf(r.pid)
        .filter((c) => !covered.has(c.workId))
        .slice(0, 5)
        .map((c) => ({ title: c.title, year: c.year, category: c.category })),
      named: { shorts: r.n7, channels: r.ch7 },
      entry:
        r.everNamed === 0
          ? { key: 'hold', why: '출연작은 뜨지만 이름을 건 쇼츠가 한 편도 없음 — 시청자가 이름으로 찾는 사람인지 확인', fresh: null }
          : entryVerdict(toEntryStats(r), { kind: 'person' }),
      past: past.get(r.pid) ?? { total: 0, items: [] },
    };
  });
}

/** 이름이 낱말의 처음에 올 때만 — 「열정이랑」 속의 '정이랑' 은 사람이 아니다 (「송 혜교」처럼 띄어 쓴 건 맞는 것으로) */
const wordStart = (name: string) => '(^|[^가-힣A-Za-z0-9])' + [...name.replace(/\s/g, '')].map((c) => c.replace(/[^가-힣A-Za-z0-9]/, '.')).join('\\s*');

/**
 * 인물 이름이 제목에 나온 옛날 100만+ 영상 — 한국어 제목, 석 달 넘은 것만.
 * 두 글자 이름(공유 · 수지 · 하하)은 보통 낱말과 겹쳐서 해시태그(#공유)로 쓴 것만 센다.
 */
export async function pastScenes(list: { id: number; name: string }[]): Promise<Map<number, { total: number; items: PastScene[] }>> {
  const people = list.map((p) => ({ id: p.id, name: p.name.trim() })).filter((p) => p.name.replace(/\s/g, '').length >= 2);
  const out = new Map<number, { total: number; items: PastScene[] }>();
  if (!people.length) return out;
  const long = people.filter((p) => p.name.replace(/\s/g, '').length >= 3);
  const two = people.filter((p) => !long.includes(p));
  const rows = await prisma.$queryRaw<
    { pid: number; total: number; id: string; title: string; views: number; publishedAt: Date; channel: string | null; isShorts: boolean }[]
  >`
    WITH h AS MATERIALIZED (
      SELECT id, title, views, "publishedAt", "channelName" AS channel, "isShorts", replace(title, ' ', '') AS t
      FROM "PastHit" WHERE title ~ '[가-힣]' AND "publishedAt" < NOW() - INTERVAL '90 days'
    ), m AS (
      SELECT p.pid, h.* FROM h JOIN unnest(${long.map((p) => p.id)}::int[], ${long.map((p) => p.name.replace(/\s/g, ''))}::text[], ${long.map((p) => wordStart(p.name))}::text[]) AS p(pid, name, re)
        -- CASE 로 순서를 못박는다 — AND 로 쓰면 DB 가 정규식을 먼저(8만 건 × 33명) 돌려 4초짜리가 53초가 됐다 (12/23)
        ON CASE WHEN strpos(h.t, p.name) > 0 THEN h.title ~ p.re ELSE false END
      UNION ALL
      SELECT p.pid, h.* FROM h JOIN unnest(${two.map((p) => p.id)}::int[], ${two.map((p) => p.name.replace(/\s/g, ''))}::text[]) AS p(pid, name)
        ON CASE WHEN strpos(h.title, '#' || p.name) > 0 THEN h.title ~ ('#' || p.name || '($|[^가-힣A-Za-z0-9])')
          -- 「#공유」는 대개 '공유하기' — 배우 이야기인 게 드러날 때만
          AND (p.name <> '공유' OR h.title ~ '배우|드라마|영화|도깨비|김고은|부산행|커피프린스|커피 프린스')
          ELSE false END
    ), r AS (
      SELECT m.*, COUNT(*) OVER (PARTITION BY pid)::int AS total, ROW_NUMBER() OVER (PARTITION BY pid ORDER BY views DESC) AS rn FROM m
    )
    SELECT pid, total, id, title, views, "publishedAt", channel, "isShorts" FROM r WHERE rn <= 6 ORDER BY pid, rn`;
  for (const r of rows) {
    const e = out.get(r.pid) ?? { total: r.total, items: [] };
    e.items.push({ id: r.id, title: r.title, views: r.views, publishedAt: r.publishedAt.toISOString(), channel: r.channel, isShorts: r.isShorts });
    out.set(r.pid, e);
  }
  return out;
}
