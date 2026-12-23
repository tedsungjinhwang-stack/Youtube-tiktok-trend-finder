/**
 * 하락 진단 — 내 유튜브 채널의 최근 영상과, 같은 팩에서 구독자가 비슷한 채널의 최근 영상을 같은 때 YouTube API 로 재서 견준다.
 * (감시 채널의 저장된 조회수는 올린 지 며칠 뒤로는 다시 재지 않아서, 지금 잰 내 영상과 섞으면 어긋난다 — 그래서 둘 다 새로 잰다)
 *
 * 하루 한 번 매시간 작업에서 돌고, 유튜브 탭의 「다시 재기」로도 돌린다. Claude 비용은 없고 YouTube 할당량만 하루 천 안팎.
 * TrendCache: mychannels:trend:v1 (판정) · mychannels:history:v1 (내 채널 하루 총 조회 기록 60일) · mychannels:packs:v1 (직접 고른 비교 팩)
 */

import { prisma } from '@/lib/db';
import { mapLimit } from '@/lib/trends/cache';
import { fetchChannelStats, fetchVideos, resolveChannelRef, ytFetch, QuotaGoneError, type YtVideo } from '@/lib/youtube/api';
import { KO_TITLE_RATIO } from '@/lib/radar/lang';
import { AGE, dailyChange, guessPacks, judge, median, ratioOf, type Form, type TrendBoard, type TrendRow, type TrendVideo } from './verdict';

export const TREND_KEY = 'mychannels:trend:v1';
const HISTORY_KEY = 'mychannels:history:v1';
const PACKS_KEY = 'mychannels:packs:v1';
const DAY = 86_400_000;
/** 비교 묶음(팩+형식)마다 견줄 채널 수 */
const PEERS = 30;

type Hist = Record<string, { url: string; uc: string; days: [day: string, views: number | null, subs: number | null][] }>;

async function read<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.trendCache.findUnique({ where: { key } }).catch(() => null);
  return (row?.payload as unknown as T) ?? fallback;
}
async function write(key: string, payload: object) {
  await prisma.trendCache.upsert({ where: { key }, create: { key, payload }, update: { payload, fetchedAt: new Date() } });
}

export const getTrend = () => read<TrendBoard | null>(TREND_KEY, null);
export const getPackChoices = () => read<Record<string, string[]>>(PACKS_KEY, {});

/** 비교할 팩 직접 고르기 — 비우면 카테고리로 짐작하던 대로 */
export async function savePackChoice(id: string, packs: string[]) {
  const [all, known] = await Promise.all([getPackChoices(), prisma.folder.findMany({ where: { name: { in: packs } }, select: { name: true } })]);
  const ok = known.map((f) => f.name).slice(0, 8);
  if (ok.length) all[id] = ok;
  else delete all[id];
  await write(PACKS_KEY, all);
}

/** 채널의 롱폼(UULF) 또는 쇼츠(UUSH) 업로드 중 최근 35일 영상 id. 하루에 여러 편 올리는 채널은 세 쪽(150편)까지 */
async function uploads(uc: string, form: Form): Promise<string[]> {
  const since = Date.now() - AGE.max * DAY;
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 3; page++) {
    let json: { items?: { contentDetails?: { videoId?: string; videoPublishedAt?: string } }[]; nextPageToken?: string };
    try {
      json = await ytFetch('/playlistItems', {
        part: 'contentDetails',
        playlistId: (form === 'long' ? 'UULF' : 'UUSH') + uc.slice(2),
        maxResults: '50',
        ...(pageToken ? { pageToken } : {}),
      });
    } catch (e) {
      if (e instanceof QuotaGoneError) throw e;
      break; // 그 형식 영상이 없는 채널은 404
    }
    let old = false;
    for (const it of json.items ?? []) {
      const at = it.contentDetails?.videoPublishedAt;
      if (at && new Date(at).getTime() < since) old = true;
      else if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
    }
    pageToken = json.nextPageToken;
    if (old || !pageToken) break;
  }
  return ids;
}

async function videosById(ids: string[]): Promise<Map<string, YtVideo>> {
  const uniq = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < uniq.length; i += 50) chunks.push(uniq.slice(i, i + 50));
  const out = new Map<string, YtVideo>();
  for (const vs of await mapLimit(chunks, 6, (c) => fetchVideos(c))) for (const v of vs) if (!v.upcoming) out.set(v.id, v);
  return out;
}

type PoolRow = { externalId: string; name: string; subs: number | null; folder: string; format: string; hist: (bigint | null)[] };

/** 팩에 든 한국어 채널 — 그 형식을 올리고 최근 일주일 안에 올린 곳 */
async function poolOf(packs: string[], form: Form, mine: string[]): Promise<PoolRow[]> {
  return prisma.$queryRaw<PoolRow[]>`
    SELECT c."externalId", COALESCE(c."displayName", c."externalId") AS name, c."subscriberCount" AS subs, f.name AS folder,
      c."contentFormat" AS format, c."viewHistory" AS hist
    FROM "Channel" c JOIN "Folder" f ON f.id = c."folderId"
    WHERE f.name = ANY(${packs}::text[]) AND c."isActive" AND c.platform = 'YOUTUBE' AND c."externalId" LIKE 'UC%'
      AND NOT (c."externalId" = ANY(${mine}::text[]))
      AND c."contentFormat" IN (${form}, 'hybrid')
      AND c."lastUploadAt" > NOW() - INTERVAL '7 days'
      AND (c."displayName" ~ '[가-힣]' OR c."koRatio" >= ${KO_TITLE_RATIO})`;
}

/** 구독자가 비슷한 순으로 — 좁은 팩(앞에 적은 팩)과 그 형식만 올리는 채널을 먼저 */
function pickPeers(pool: PoolRow[], packs: string[], form: Form, subs: number): PoolRow[] {
  const target = Math.log10(Math.max(1000, subs));
  const far = (r: PoolRow) => Math.abs(Math.log10(Math.max(1000, r.subs ?? 1000)) - target) + (r.format === form ? 0 : 0.3) + (r.folder === packs[0] ? 0 : 0.2);
  return [...pool].sort((a, b) => far(a) - far(b)).slice(0, PEERS);
}

const age = (v: YtVideo, now: number) => (now - v.publishedAt.getTime()) / DAY;
const slim = (v: YtVideo, now: number): TrendVideo => ({ id: v.id, title: v.title.slice(0, 90), views: v.views, ageDays: Math.round(age(v, now) * 10) / 10 });

/** 업로드 습관이 바뀐 것 — 주당 편수와 길이가 눈에 띄게(1.5배) 달라졌을 때만 */
export function habitChanges(vs: YtVideo[], now: number): string[] {
  const r = vs.filter((v) => age(v, now) < AGE.split);
  const b = vs.filter((v) => age(v, now) >= AGE.split);
  const out: string[] = [];
  if (b.length >= 4) {
    // 그 전 구간은 받은 것 중 가장 오래된 영상까지만 (새 채널 · 아주 많이 올리는 채널)
    const span = Math.max(7, Math.max(...b.map((v) => age(v, now))) - AGE.split);
    const wr = (r.length / AGE.split) * 7;
    const wb = (b.length / span) * 7;
    if (wr <= wb / 1.5 || wr >= wb * 1.5) out.push(`업로드 주 ${wb.toFixed(1)}편 → ${wr.toFixed(1)}편`);
  }
  if (b.length >= 4 && r.length >= 3) {
    const lr = median(r.map((v) => v.durationSec));
    const lb = median(b.map((v) => v.durationSec));
    const len = (s: number) => (s >= 90 ? `${Math.round(s / 60)}분` : `${Math.round(s)}초`);
    if (lr > 0 && lb > 0 && (lr <= lb / 1.5 || lr >= lb * 1.5)) out.push(`길이 ${len(lb)} → ${len(lr)}`);
  }
  return out;
}

/** 내 채널 총 조회 기록에서 하루 변화. 빠진 날은 null 로 채운다 */
function ownDaily(days: Hist[string]['days']) {
  if (days.length < 2) return null;
  const byDay = new Map(days.map(([d, v]) => [d, v]));
  const last = new Date(days[days.length - 1][0] + 'T00:00:00Z').getTime();
  const n = Math.min(31, Math.round((last - new Date(days[0][0] + 'T00:00:00Z').getTime()) / DAY) + 1);
  return dailyChange(Array.from({ length: n }, (_, i) => byDay.get(new Date(last - (n - 1 - i) * DAY).toISOString().slice(0, 10)) ?? null));
}

export async function refreshTrend(): Promise<TrendBoard> {
  const now = Date.now();
  const errors: string[] = [];
  const [mine, hist, choices] = await Promise.all([
    prisma.myChannel.findMany({ where: { platform: 'YOUTUBE', isActive: true }, select: { id: true, name: true, category: true, url: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    read<Hist>(HISTORY_KEY, {}),
    getPackChoices(),
  ]);

  // ① 내 채널 주소 → 채널 ID (주소가 그대로면 저장해 둔 것)
  const uc = new Map<string, string>();
  await mapLimit(mine, 5, async (m) => {
    if (!m.url?.trim()) return void errors.push(`${m.name}: 채널 주소가 없음`);
    const known = hist[m.id];
    try {
      const id = known?.url === m.url ? known.uc : await resolveChannelRef(m.url);
      if (id) uc.set(m.id, id);
      else errors.push(`${m.name}: 주소(${m.url})로 채널을 찾지 못함`);
    } catch (e) {
      if (e instanceof QuotaGoneError) throw e;
      errors.push(`${m.name}: ${(e as Error).message.slice(0, 80)}`);
    }
  });

  // ② 오늘 총 조회수를 기록에 덧붙인다
  const stats = new Map((await fetchChannelStats([...new Set(uc.values())])).map((s) => [s.id, s]));
  const today = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
  const nextHist: Hist = {};
  for (const m of mine) {
    const id = uc.get(m.id);
    if (!id) {
      if (hist[m.id]) nextHist[m.id] = hist[m.id];
      continue;
    }
    const st = stats.get(id);
    if (!st) errors.push(`${m.name}: 유튜브에서 채널이 보이지 않음 (삭제·정지됐거나 주소가 바뀜)`);
    // 다른 채널로 주소를 바꿨으면 기록은 새로
    const days = (hist[m.id]?.uc === id ? hist[m.id].days : []).filter(([d]) => d !== today);
    if (st?.viewCount != null) days.push([today, Number(st.viewCount), st.subscriberCount]);
    nextHist[m.id] = { url: m.url!, uc: id, days: days.slice(-60) };
  }
  await write(HISTORY_KEY, nextHist);

  // ③ 내 영상 — 롱폼·쇼츠 중 주로 올리는 쪽으로 견준다 (카테고리에 「롱폼」이 있으면 롱폼)
  const live = mine.filter((m) => uc.has(m.id) && stats.has(uc.get(m.id)!));
  const lists = new Map(
    await mapLimit(live, 5, async (m): Promise<[string, Record<Form, string[]>]> => {
      const [long, shorts] = await Promise.all([uploads(uc.get(m.id)!, 'long'), uploads(uc.get(m.id)!, 'shorts')]);
      return [m.id, { long, shorts }];
    })
  );
  const plan = live.map((m) => {
    const l = lists.get(m.id)!;
    const saysLong = /롱폼/.test(m.category ?? '');
    const form: Form = saysLong && l.long.length > 0 ? 'long' : l.long.length > l.shorts.length ? 'long' : l.shorts.length ? 'shorts' : saysLong ? 'long' : 'shorts';
    const chosen = choices[m.id];
    const packs = chosen?.length ? chosen : guessPacks(m.category);
    return { m, form, ids: l[form], packs, packsChosen: !!chosen?.length, group: packs.length ? `${form}|${packs.join('|')}` : null };
  });

  // ④ 비교 묶음(팩+형식)마다 비슷한 채널을 고른다
  const mineIds = [...uc.values()];
  const groups = new Map<string, { pool: PoolRow[]; peers: PoolRow[]; form: Form; market: number | null }>();
  for (const p of plan) {
    if (!p.group || groups.has(p.group)) continue;
    const pool = await poolOf(p.packs, p.form, mineIds);
    const subs = median(plan.filter((x) => x.group === p.group).map((x) => stats.get(uc.get(x.m.id)!)?.subscriberCount ?? 1000));
    const changes = pool.map((r) => dailyChange(r.hist.map((x) => (x == null ? null : Number(x))))).filter((d): d is NonNullable<typeof d> => !!d && d.before >= 100);
    groups.set(p.group, { pool, peers: pickPeers(pool, p.packs, p.form, subs), form: p.form, market: changes.length >= 8 ? median(changes.map((d) => d.ratio)) : null });
  }

  // ⑤ 비교 채널의 영상까지 한꺼번에 지금 조회수로 (같은 채널이 여러 묶음에 있으면 한 번만)
  const wanted = new Map<string, { id: string; form: Form }>();
  for (const g of groups.values()) for (const r of g.peers) wanted.set(`${g.form}|${r.externalId}`, { id: r.externalId, form: g.form });
  const peerIds = new Map(await mapLimit([...wanted], 10, async ([k, w]): Promise<[string, string[]]> => [k, await uploads(w.id, w.form)]));
  const vids = await videosById([...plan.flatMap((p) => p.ids), ...[...peerIds.values()].flat()]);
  const pick = (ids: string[]) => ids.map((id) => vids.get(id)).filter((v): v is YtVideo => !!v);

  const compared = new Map(
    [...groups].map(([key, g]) => {
      const ratios: number[] = [];
      const hits: TrendRow['peerHits'] = [];
      for (const r of g.peers) {
        const vs = pick(peerIds.get(`${g.form}|${r.externalId}`) ?? []);
        const x = ratioOf(vs.map((v) => ({ views: v.views, ageDays: age(v, now) })));
        if (x.ratio != null) ratios.push(x.ratio);
        const usual = median(vs.map((v) => v.views));
        if (vs.length < 6 || usual < 100) continue;
        const top = vs.filter((v) => age(v, now) < AGE.split).sort((a, b) => b.views - a.views)[0];
        if (top && top.views >= usual * 2 && top.views >= 10_000) hits.push({ ...slim(top, now), channel: r.name, times: Math.round((top.views / usual) * 10) / 10 });
      }
      return [key, { ratios, hits: hits.sort((a, b) => b.views - a.views).slice(0, 5) }] as const;
    })
  );

  const rows = plan.map((p): TrendRow => {
    const vs = pick(p.ids);
    const g = p.group ? groups.get(p.group)! : null;
    const c = p.group ? compared.get(p.group)! : null;
    const r = ratioOf(vs.map((v) => ({ views: v.views, ageDays: age(v, now) })));
    const verdict = g
      ? judge({ mine: r, peers: c!.ratios, market: g.market, lastUploadDays: vs.length ? Math.min(...vs.map((v) => age(v, now))) : null })
      : { key: 'few' as const, why: '견줄 채널팩을 아직 못 정함 — 아래에서 골라 주세요', rel: null, rank: null };
    const recent = vs.filter((v) => age(v, now) >= AGE.min && age(v, now) < AGE.split).sort((a, b) => b.views - a.views);
    const days = nextHist[p.m.id]?.days ?? [];
    return {
      id: p.m.id,
      name: p.m.name,
      category: p.m.category,
      form: vs.length ? p.form : null,
      packs: p.packs,
      packsChosen: p.packsChosen,
      verdict,
      mine: vs.length ? r : null,
      peers: c?.ratios.length ?? 0,
      market: g?.market ?? null,
      daily: ownDaily(days),
      historyDays: days.length,
      subscribers: stats.get(uc.get(p.m.id)!)?.subscriberCount ?? null,
      changes: habitChanges(vs, now),
      best: recent.slice(0, 2).map((v) => slim(v, now)),
      worst: recent.length >= 4 ? recent.slice(-2).map((v) => slim(v, now)) : [],
      peerHits: c?.hits ?? [],
    };
  });
  const board: TrendBoard = { generatedAt: new Date(now).toISOString(), rows, errors };
  await write(TREND_KEY, board);
  return board;
}
