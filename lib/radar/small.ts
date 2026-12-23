/**
 * 작은 채널 반복 반응 — 구독 1만 이하인데 영상이 「자주」 10만을 넘는 한국어 채널과, 그 채널들이 반복해서 터뜨리는 소재.
 *
 * 구독자가 거의 없는데 조회가 반복해서 나오면 채널 힘이 아니라 소재·형식이 통한 것이다. 양산형 레이더(구독 8만 이하를 하루 조회 순)에서는
 * 하루 조회가 큰 채널에 밀려 안 보인다. 최고 조회 하나가 아니라 중앙값과 10만+ 비율로 본다.
 *
 * 광고로 조회를 산 브랜드 채널은 좋아요 비율로 거른다 — 보통 쇼츠는 0.3% 이상인데 광고 채널은 0.03% 안팎 (2026-12-23 실측).
 * 가벼운 집계(채널 표에서 수십 곳만 골라 그 채널 영상만 읽음)라 매시간 작업에서 5시간마다 한 번 계산한다.
 */

import { prisma } from '@/lib/db';
import { KO_TITLE_RATIO } from './lang';
import { META_PACKS } from './playbook';
import { HIT_VIEWS } from './verdict';

const H = 3_600_000;
const KEY = 'radar:small:v1';

export const SMALL_MAX_SUBS = 10_000;
/** 영상이 이보다 적으면 「반복」이라고 할 수 없다 */
const MIN_VIDEOS = 5;
/** 중앙값이 10만에 못 미쳐도 10만+ 가 이만큼 자주 나오면 넣는다 */
const MIN_HITS = 5;
const MIN_HIT_RATE = 0.35;
/** 조회 대비 좋아요가 이보다 낮으면 광고로 본다 */
const AD_LIKE_RATE = 0.001;

export type SmallChannel = {
  externalId: string;
  name: string;
  pack: string;
  subscribers: number;
  createdAt: string | null;
  /** 최근 30일(올린 지 하루 넘은) 영상 수 · 그중 10만+ · 중앙값 */
  videos: number;
  hits: number;
  medianViews: number;
  /** 중앙값이 10만 이상 — 「평소에도」 10만 */
  steady: boolean;
  /** 10만+ 영상 제목에서 반복되는 말 · 같이 붙은 작품 */
  words: { word: string; n: number }[];
  works: { title: string; n: number }[];
  tops: { id: string; title: string; views: number }[];
};
export type SmallTopic = { word: string; channels: number; videos: number; names: string[]; top: { id: string; title: string; views: number } };
export type SmallBoard = {
  generatedAt: string;
  channels: SmallChannel[];
  /** 어느 팩에서 이런 채널이 나오나 */
  packs: { pack: string; channels: number }[];
  /** 서로 다른 작은 채널 2곳 이상에서 10만+ 를 낸 말·작품 */
  topics: SmallTopic[];
};

/* ───────────── 제목에서 소재 말 뽑기 ───────────── */

const PARTICLE = /(에서|에게|한테|까지|부터|처럼|보다|이랑|이라고|라고|은|는|이|가|을|를|의|에|도|로|와|과|랑|만)$/;
/** 어느 제목에나 붙는 말 — 소재가 아니다 */
const STOP = new Set(
  ('쇼츠 숏츠 레전드 이유 진짜 지금 반응 영상 모음 근황 순간 결국 사람 사람들 하는 했던 때문에 있는 없는 그리고 하지만 이렇게 저렇게 어떻게 갑자기 드디어 역대급 ' +
    '최고 최초 충격 실제 실제로 모두 모든 정말 너무 이런 저런 그런 이게 그게 저게 이걸 그걸 하면 되는 되면 같은 다른 우리 내가 나는 네가 그냥 다시 바로 아직 이미 ' +
    '오늘 어제 내일 요즘 최근 마지막 처음 하나 ㅋㅋ ㅋㅋㅋ ㅋㅋㅋㅋ ㅋㅋㅋㅋㅋ 추천 추천영상 구독 좋아요 한국 하이라이트 명장면 결말 리뷰 몰아보기 알고 보니 본 된 한 할 때 수 것 왜 더 안 못 잘 ' +
    '만든 만에 나온 나오는 보는 보면 남자 여자 웃긴 재밌는 유머 이슈 꿀잼 일상 정도 이후 당시 과거 현재 생각 장면 대한 위해 통해 vs feat full ep ' +
    '연기 아이돌 멤버 맴버 배우 여배우 선수 가수 감독 드라마 영화 예능 애니 만화 경기 방송 무대 사진 이야기 방법 사실 등장 공개 상황 모습 행동 능력 연출 정리 결과 순위 연구 연구로 밝혀진 의외로 의외의 놀라운 엄청난 대단한 특별한 완벽한 이상한 무서운 귀여운 미친 숨겨진 유일한').split(' ')
);

/** 제목의 말들 (해시태그 포함, 한 영상에서 같은 말은 한 번) */
export function titleWords(title: string): string[] {
  const out = new Set<string>();
  for (const raw of title.toLowerCase().replace(/https?:\S+/g, ' ').split(/[^0-9a-z가-힣]+/)) {
    if (raw.length < 2 || raw.length > 15 || /^\d+[a-z가-힣]?$/.test(raw) || STOP.has(raw)) continue;
    // 「충격적인 · 사랑스러운」 같은 꾸밈말은 소재가 아니다
    if (/(적인|적으로|스러운|스럽게)$/.test(raw)) continue;
    if (/^(shorts?|short|youtube|kpop|fyp|viral|video|reels|the|and|for|with|you)$/.test(raw)) continue;
    out.add(raw);
  }
  return [...out];
}

/** 조사를 뗀 말이 다른 제목에 따로 나올 때만 뗀다 ("페이커가"+"페이커" → 페이커, "고양이" 는 그대로) */
export function mergeParticles(words: Iterable<string>): (w: string) => string {
  const all = new Set(words);
  return (w) => {
    const base = w.replace(PARTICLE, '');
    return base !== w && base.length >= 2 && all.has(base) && !STOP.has(base) ? base : w;
  };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
};

/* ───────────── 계산 ───────────── */

export async function getSmall(o: { force?: boolean } = {}): Promise<SmallBoard | null> {
  if (!o.force) {
    const c = await prisma.trendCache.findUnique({ where: { key: KEY } }).catch(() => null);
    // 화면은 저장본만 (없으면 자리를 비운다) — 계산은 매시간 작업이 한다. 이틀 넘게 멈췄으면 옛 숫자를 보여 주지 않는다
    return c && Date.now() - c.fetchedAt.getTime() < 48 * H ? (c.payload as unknown as SmallBoard) : null;
  }
  const out = await computeSmall();
  await prisma.trendCache.upsert({ where: { key: KEY }, create: { key: KEY, payload: out as object }, update: { payload: out as object, fetchedAt: new Date() } });
  return out;
}

type VRow = { channelId: string; id: string; title: string; views: number; likes: number | null; work: string | null };

async function computeSmall(): Promise<SmallBoard> {
  // 후보를 넉넉히 고르고(평소 4만+ · 아직 평소값이 없는 새 채널은 하루 10만+) 아래에서 30일 영상으로 확인한다
  const chans = await prisma.$queryRaw<{ id: string; externalId: string; name: string | null; pack: string; subs: number; created: Date | null }[]>`
    SELECT c.id, c."externalId", c."displayName" AS name, f.name AS pack, c."subscriberCount" AS subs, c."channelCreatedAt" AS created
    FROM "Channel" c JOIN "Folder" f ON f.id = c."folderId"
    WHERE c."isActive" AND c.platform = 'YOUTUBE' AND c."subscriberCount" BETWEEN 1 AND ${SMALL_MAX_SUBS}::int
      AND (c."baselineMedian" >= 40000 OR (c."baselineMedian" IS NULL AND c."dailyViews" >= 100000))
      AND c."lastUploadAt" > NOW() - INTERVAL '10 days'
      AND f.name <> ALL(${META_PACKS}::text[]) AND f.name NOT LIKE '\\_\\_%'
      AND (c."displayName" ~ '[가-힣]' OR c."koRatio" >= ${KO_TITLE_RATIO})
    LIMIT 200`;
  const generatedAt = new Date().toISOString();
  if (!chans.length) return { generatedAt, channels: [], packs: [], topics: [] };
  const vids = await prisma.$queryRaw<VRow[]>`
    SELECT v."channelId", v.id, v.title, v.views, v.likes, w.title AS work
    FROM "RadarVideo" v LEFT JOIN "RadarWork" w ON w.id = v."workId"
    WHERE v."channelId" = ANY(${chans.map((c) => c.id)}::text[])
      AND v."publishedAt" BETWEEN NOW() - INTERVAL '30 days' AND NOW() - INTERVAL '1 day'`;
  return { generatedAt, ...summarizeSmall(chans, vids) };
}

export function summarizeSmall(
  chans: { id: string; externalId: string; name: string | null; pack: string; subs: number; created: Date | null }[],
  vids: VRow[]
): Omit<SmallBoard, 'generatedAt'> {
  const byCh = new Map<string, VRow[]>();
  for (const v of vids) byCh.set(v.channelId, [...(byCh.get(v.channelId) ?? []), v]);
  const picked = chans
    .map((c) => {
      const list = byCh.get(c.id) ?? [];
      if (list.length < MIN_VIDEOS) return null;
      const hits = list.filter((v) => v.views >= HIT_VIEWS).sort((a, b) => b.views - a.views);
      const med = median(list.map((v) => v.views));
      const steady = med >= HIT_VIEWS;
      if (!(steady && hits.length >= 3) && !(hits.length >= MIN_HITS && hits.length / list.length >= MIN_HIT_RATE)) return null;
      const liked = list.filter((v) => v.likes != null);
      const views = liked.reduce((a, v) => a + v.views, 0);
      if (views > 0 && liked.reduce((a, v) => a + v.likes!, 0) / views < AD_LIKE_RATE) return null;
      return { c, list, hits, med, steady };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => Number(b.steady) - Number(a.steady) || b.med - a.med);

  const base = mergeParticles(picked.flatMap((p) => p.hits.flatMap((v) => titleWords(v.title))));
  /** 말 → 채널마다 10만+ 영상 */
  const topic = new Map<string, Map<string, VRow[]>>();
  const channels = picked.map(({ c, list, hits, med, steady }): SmallChannel => {
    const words = new Map<string, number>();
    const works = new Map<string, number>();
    // 채널 이름은 소재가 아니다 (모든 영상에 붙는 말은 둔다 — 한 그룹·종목만 파는 채널이면 그게 바로 소재다)
    const own = (c.name ?? '').toLowerCase().replace(/\s+/g, '');
    for (const v of hits) {
      if (v.work) works.set(v.work, (works.get(v.work) ?? 0) + 1);
      const ws = new Set(titleWords(v.title).map(base).filter((w) => !own.includes(w)));
      for (const w of ws) words.set(w, (words.get(w) ?? 0) + 1);
      for (const w of new Set([...ws, ...(v.work ? [v.work] : [])])) {
        const m = topic.get(w) ?? new Map<string, VRow[]>();
        m.set(c.id, [...(m.get(c.id) ?? []), v]);
        topic.set(w, m);
      }
    }
    return {
      externalId: c.externalId,
      name: c.name ?? c.externalId,
      pack: c.pack,
      subscribers: c.subs,
      createdAt: c.created?.toISOString() ?? null,
      videos: list.length,
      hits: hits.length,
      medianViews: med,
      steady,
      words: [...words].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([word, n]) => ({ word, n })),
      works: [...works].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([title, n]) => ({ title, n })),
      tops: hits.slice(0, 3).map((v) => ({ id: v.id, title: v.title, views: v.views })),
    };
  });

  const nameOf = new Map(picked.map((p) => [p.c.id, p.c.name ?? p.c.externalId]));
  const topics = [...topic]
    .map(([word, m]): SmallTopic => {
      const vs = [...m.values()].flat();
      const top = vs.reduce((a, b) => (b.views > a.views ? b : a));
      return { word, channels: m.size, videos: vs.length, names: [...m.keys()].map((id) => nameOf.get(id)!), top: { id: top.id, title: top.title, views: top.views } };
    })
    // 세 편뿐이면 대개 「분위기 · 선수들 · 습관」처럼 우연히 겹친 말이다 — 12/23 결과에서 진짜 소재는 거의 7편 이상이었다
    .filter((t) => t.channels >= 2 && t.videos >= 4)
    .sort((a, b) => b.channels - a.channels || b.videos - a.videos)
    .slice(0, 12);
  const packs = new Map<string, number>();
  for (const c of channels) packs.set(c.pack, (packs.get(c.pack) ?? 0) + 1);
  return { channels, packs: [...packs].map(([pack, n]) => ({ pack, channels: n })).sort((a, b) => b.channels - a.channels), topics };
}
