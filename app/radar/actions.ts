'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import {
  getHotVideos,
  getPastHits,
  getRanking,
  getWatchlist,
  type HotQuery,
  type HotResult,
  type PastQuery,
  type PastResult,
  type RankingQuery,
  type RankingResult,
  type WatchlistResult,
} from '@/lib/radar/queries';
import type { RadarData } from '@/lib/radar/types';
import { getPersons } from '@/lib/radar/persons';
import { getSources, type SourceKind } from '@/lib/radar/sources';
import { getRadarData, type WorksPeriod } from '@/lib/radar/works';
import {
  assignVideoWork,
  blockAlias,
  confirmGuess,
  matchAdmin,
  rememberAlias,
  searchWorks,
  unblockAlias,
  unmatchVideo,
  workAliases,
  type MatchAdmin,
  type WorkPick,
} from '@/lib/radar/fix';
import {
  acceptAllSuggested,
  acceptCandidate,
  addCandidatesByLinks,
  listCandidates,
  rejectCandidate,
  restoreCandidate,
  rookiesInPacks,
  type CandidateList,
  type RookieRow,
} from '@/lib/radar/discover';
import {
  AWARD_CALENDAR,
  getAwards,
  getGolden,
  getSameSeasonPast,
  getSchedule,
  getSeason,
  getSpeed,
} from '@/lib/radar/tabs';
import { changeViaPc, viaPc } from '@/lib/radar/viaPc';
import { ON_WEB } from '@/lib/radar/webKey';

// 웹에서는 계산하지 않고 PC 가 보내 둔 결과를 읽는다(read) · 고치기는 PC 에 부탁한다(change)
const read = <T>(name: string, args: unknown[], here: () => Promise<T>): Promise<T> => (ON_WEB ? viaPc<T>(name, args) : here());
const change = <T>(name: string, args: unknown[], touches: string[], here: () => Promise<T>): Promise<T> =>
  ON_WEB ? changeViaPc<T>(name, args, touches) : here();
const CANDIDATES = ['candidatesAction', 'rookiesInPacksAction', 'watchlistAction', 'page'];
const WORKS = ['matchAdminAction', 'workAliasesAction', 'hotVideosAction', 'radarDataAction', 'homeAction', 'page'];
const WATCHED = ['watchlistAction', 'hotVideosAction', 'rankingAction', 'page'];

/* ── 신규 발굴 ── */
export async function candidatesAction(status: 'new' | 'added' | 'rejected'): Promise<CandidateList> {
  return read('candidatesAction', [status], () => listCandidates(status));
}
export async function acceptCandidateAction(id: string, target: { folderId?: string; newFolder?: string }) {
  return change('acceptCandidateAction', [id, target], CANDIDATES, async () => {
    const r = await acceptCandidate(id, target);
    revalidatePath('/radar');
    return r;
  });
}
export async function rejectCandidateAction(id: string): Promise<void> {
  return change('rejectCandidateAction', [id], CANDIDATES, async () => {
    await rejectCandidate(id);
  });
}
export async function restoreCandidateAction(id: string): Promise<void> {
  return change('restoreCandidateAction', [id], CANDIDATES, async () => {
    await restoreCandidate(id);
  });
}
export async function acceptAllSuggestedAction(minScore: number): Promise<number> {
  return change('acceptAllSuggestedAction', [minScore], CANDIDATES, async () => {
    const n = await acceptAllSuggested(minScore);
    revalidatePath('/radar');
    return n;
  });
}
export async function addCandidatesAction(text: string) {
  return change('addCandidatesAction', [text], CANDIDATES, () => addCandidatesByLinks(text));
}
export async function rookiesInPacksAction(): Promise<RookieRow[]> {
  return read('rookiesInPacksAction', [], () => rookiesInPacks());
}

/* ── 작품 인식 고치기 ── */
export async function searchWorksAction(q: string): Promise<WorkPick[]> {
  return read('searchWorksAction', [q], () => searchWorks(q));
}
/** 작품 인식을 손으로 고치면 저장해 둔 막 뜨는 작품 화면(10분)을 버려 바로 반영되게 */
async function dropWorksCache() {
  await prisma.trendCache.deleteMany({ where: { key: { startsWith: 'radar:works:' } } }).catch(() => {});
}
export async function assignVideoWorkAction(videoId: string, pick: WorkPick, remember?: string): Promise<void> {
  return change('assignVideoWorkAction', [videoId, pick, remember], WORKS, async () => {
    await assignVideoWork(videoId, pick, remember);
    await dropWorksCache();
  });
}
export async function rememberAliasAction(text: string, workId: string): Promise<void> {
  return change('rememberAliasAction', [text, workId], WORKS, async () => {
    await rememberAlias(text, workId);
    await dropWorksCache();
  });
}
export async function unmatchVideoAction(videoId: string): Promise<void> {
  return change('unmatchVideoAction', [videoId], WORKS, async () => {
    await unmatchVideo(videoId);
    await dropWorksCache();
  });
}
export async function confirmGuessAction(videoId: string): Promise<void> {
  return change('confirmGuessAction', [videoId], WORKS, async () => {
    await confirmGuess(videoId);
    await dropWorksCache();
  });
}
export async function blockAliasAction(text: string): Promise<number> {
  return change('blockAliasAction', [text], WORKS, async () => {
    const n = await blockAlias(text);
    await dropWorksCache();
    return n;
  });
}
export async function unblockAliasAction(text: string): Promise<void> {
  return change('unblockAliasAction', [text], WORKS, async () => {
    await unblockAlias(text);
    await dropWorksCache();
  });
}
export async function workAliasesAction(workId: string): Promise<{ text: string; count: number }[]> {
  return read('workAliasesAction', [workId], () => workAliases(workId));
}
export async function matchAdminAction(): Promise<MatchAdmin> {
  return read('matchAdminAction', [], () => matchAdmin());
}

export async function radarDataAction(period: WorksPeriod): Promise<RadarData> {
  return read('radarDataAction', [period], () => getRadarData(period));
}

export async function personsAction() {
  return read('personsAction', [], () => getPersons());
}
export async function scheduleAction() {
  return read('scheduleAction', [], () => getSchedule());
}
export async function seasonAction() {
  return read('seasonAction', [], () => getSeason());
}
/** 원본 채널 레이더 — 미리 계산해 둔 것 (6시간마다) */
export async function sourcesAction(kind: SourceKind) {
  return read('sourcesAction', [kind], () => getSources(kind));
}
export async function goldenAction() {
  return read('goldenAction', [], () => getGolden());
}
export async function speedAction() {
  return read('speedAction', [], () => getSpeed());
}
export async function awardsAction() {
  return read('awardsAction', [], async () => ({ ...(await getAwards()), calendar: AWARD_CALENDAR }));
}
/** 홈 — 지금 터지는 쇼츠·뜨는 작품·오늘 편성·작년 이맘때 터진 영상 */
export async function homeAction() {
  return read('homeAction', [], async () => {
    const [hot, works, schedule, past] = await Promise.all([
      getHotVideos({ format: 'shorts', window: 6, sort: 'rising', excludeWhale: false }),
      getRadarData('3d'),
      // 편성표는 수집기가 미리 받아 두지만, 비어 있으면 홈이 오래 기다리지 않게 5초까지만
      Promise.race([getSchedule().catch(() => []), new Promise<Awaited<ReturnType<typeof getSchedule>>>((r) => setTimeout(() => r([]), 5000))]),
      getSameSeasonPast(12),
    ]);
    return { hot: hot.items.slice(0, 10), status: hot.status, works, schedule: schedule.slice(0, 2), past };
  });
}

/** 채널팩 이름으로 관심 목록에 넣기 (팬튜브·코미디 등 묶음 화면에서) */
export async function watchFoldersByNameAction(names: string[]): Promise<{ ok: boolean; count: number }> {
  return change('watchFoldersByNameAction', [names], WATCHED, async () => {
    const r = await prisma.folder.updateMany({ where: { name: { in: names } }, data: { watched: true } });
    revalidatePath('/radar');
    return { ok: true, count: r.count };
  });
}

export async function rankingAction(q: RankingQuery): Promise<RankingResult> {
  return read('rankingAction', [q], () => getRanking(q));
}

export async function hotVideosAction(q: HotQuery): Promise<HotResult> {
  return read('hotVideosAction', [q], () => getHotVideos(q));
}

export async function pastHitsAction(q: PastQuery): Promise<PastResult> {
  return read('pastHitsAction', [q], () => getPastHits(q));
}

export async function watchlistAction(): Promise<WatchlistResult> {
  return read('watchlistAction', [], () => getWatchlist());
}

/** 관심 목록에 넣기/빼기 — 넣은 폴더의 채널은 다음 수집부터 영상까지 추적한다 */
export async function setFolderWatchedAction(folderId: string, watched: boolean): Promise<{ ok: boolean }> {
  return change('setFolderWatchedAction', [folderId, watched], WATCHED, async () => {
    try {
      await prisma.folder.update({ where: { id: folderId }, data: { watched } });
      revalidatePath('/radar');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
}
