/**
 * 작품 인식 직접 고치기 — 화면의 「이 작품 아님」·「다른 작품으로」·「이 말은 작품 아님」.
 * 영상 하나만 고치면 그 영상은 다시 찾지 않고(matchLocked), 말(별칭)을 막거나 정하면 그 말이 걸린 영상 전체에 적용된다.
 */

import { waitUntil } from '@vercel/functions';
import { prisma } from '@/lib/db';
import { candidatesOf, mainTitle, normalizeAlias } from './match';
import { categoryOf, tmdb } from './tmdb';
import type { WorkCategory } from './types';

const H = 3_600_000;

export type WorkPick = {
  mediaType: 'tv' | 'movie';
  tmdbId: number;
  title: string;
  year: string | null;
  category: WorkCategory;
  posterPath: string | null;
  popularity: number;
};

type SearchRow = {
  id: number;
  media_type: string;
  name?: string;
  title?: string;
  original_name?: string;
  original_title?: string;
  first_air_date?: string;
  release_date?: string;
  poster_path?: string | null;
  popularity?: number;
  genre_ids?: number[];
  origin_country?: string[];
  original_language?: string;
};

async function searchMulti(query: string): Promise<SearchRow[]> {
  const r = await tmdb<{ results?: SearchRow[] }>('/search/multi', { query, include_adult: 'false' });
  return (r.results ?? []).filter((x) => x.media_type === 'tv' || x.media_type === 'movie');
}

/**
 * 붙여 쓴 말(#낭만닥터김사부)은 TMDB 가 그대로는 못 찾는다 — 띄어 쓸 만한 자리로 나눠 다시 묻는 검색어.
 * "낭만닥터김사부" → 낭만 · 낭만닥 · 낭만닥터 · 낭만 닥터 · 낭만닥 터김 · 낭만닥터 김사 …
 */
function splitQueries(compact: string): string[] {
  const out = [compact.slice(0, 2), compact.slice(0, 3), compact.slice(0, 4), compact.slice(-3)];
  for (let i = 2; i <= Math.min(5, compact.length - 2); i++) out.push(`${compact.slice(0, i)} ${compact.slice(i, i + 2)}`);
  return [...new Set(out)];
}

/** TMDB 에서 작품 찾기 (작품을 직접 지정할 때). 이름이 같은 작품을 맨 앞에 */
export async function searchWorks(q: string): Promise<WorkPick[]> {
  const query = q.replace(/^#/, '').trim();
  const norm = normalizeAlias(query);
  if (!norm) return [];
  const titles = (x: SearchRow) => [x.name, x.title, x.original_name, x.original_title].filter((t): t is string => !!t);
  const exact = (x: SearchRow) => titles(x).some((t) => normalizeAlias(t) === norm || normalizeAlias(mainTitle(t)) === norm);
  const near = (x: SearchRow) => titles(x).some((t) => normalizeAlias(t).includes(norm));

  const rows = await searchMulti(query);
  if (!rows.some(near) && !/\s/.test(query) && norm.length >= 4) {
    // 나눠 물은 것 중에서는 붙여 썼을 때 그 말이 들어 있는 제목만 (앞 두 글자만 같은 엉뚱한 작품은 뺀다)
    const more = await Promise.all(splitQueries(norm).map((s) => searchMulti(s).catch(() => [])));
    rows.push(...more.flat().filter(near));
  }
  const seen = new Set<string>();
  return rows
    .filter((x) => {
      const id = `${x.media_type}:${x.id}`;
      return seen.has(id) ? false : (seen.add(id), true);
    })
    .map((x, i) => ({ x, i, rank: exact(x) ? 0 : near(x) ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank || (a.rank === 0 ? (b.x.popularity ?? 0) - (a.x.popularity ?? 0) : 0) || a.i - b.i)
    .slice(0, 8)
    .map(({ x }) => ({
      mediaType: x.media_type as 'tv' | 'movie',
      tmdbId: x.id,
      title: (x.name || x.title || '').trim(),
      year: (x.first_air_date || x.release_date || '').slice(0, 4) || null,
      category: categoryOf(x.media_type as 'tv' | 'movie', x),
      posterPath: x.poster_path ?? null,
      popularity: x.popularity ?? 0,
    }));
}

async function ensureWork(p: WorkPick): Promise<string> {
  const id = `${p.mediaType}:${p.tmdbId}`;
  await prisma.radarWork.upsert({
    where: { id },
    create: { id, tmdbId: p.tmdbId, mediaType: p.mediaType, title: p.title, year: p.year, category: p.category, posterPath: p.posterPath, popularity: p.popularity },
    update: {},
  });
  return id;
}

/** 작품 클립 팩 (match.ts 의 DRAMA_FOLDER_RE 와 같은 뜻) */
const CLIP_FOLDER = '(영드짜|드짜|드라마|영화|예능|애니)';

/** 그 말로 작품이 붙은 영상(직접 고친 건 빼고)을 떼고 다시 찾게 */
async function requeueAttached(alias: string, workId: string | null | undefined): Promise<number> {
  if (!workId) return 0;
  const rows = await prisma.radarVideo.findMany({
    where: { workId, matchLocked: false, matchedBy: { not: null } },
    select: { id: true, matchedBy: true },
  });
  const ids = rows.filter((r) => normalizeAlias(r.matchedBy!) === alias).map((r) => r.id);
  if (!ids.length) return 0;
  return (await prisma.radarVideo.updateMany({ where: { id: { in: ids } }, data: { matchedAt: null } })).count;
}

/**
 * 그 말이 들어 있는 최근 14일 영상을 다시 찾게 — 작품 클립 팩에서만.
 * 전체 영상(약 60만 줄)을 읽으면 끝나지 않으므로 DB 에서 먼저 거르고, 정확한 비교는 뽑아 온 것만.
 */
async function requeueMentions(alias: string): Promise<number> {
  const rows = await prisma.$queryRaw<{ id: string; title: string; tags: string[]; descTags: string[]; matchedBy: string | null }[]>`
    SELECT v.id, v.title, v.tags, v."descTags", v."matchedBy"
    FROM "RadarVideo" v JOIN "Channel" c ON c.id = v."channelId" JOIN "Folder" f ON f.id = c."folderId"
    WHERE v."publishedAt" > ${new Date(Date.now() - 14 * 24 * H)} AND NOT v."matchLocked" AND f.name ~ ${CLIP_FOLDER}
      AND lower(regexp_replace(concat_ws(' ', v.title, v."matchedBy", array_to_string(v.tags, ' '), array_to_string(v."descTags", ' ')), '[^[:alnum:]]', '', 'g'))
        LIKE ${`%${alias}%`}`;
  const ids = rows
    .filter(
      (r) =>
        (r.matchedBy && normalizeAlias(r.matchedBy) === alias) ||
        candidatesOf(r.title, r.tags, r.descTags).some((c) => normalizeAlias(c.text) === alias)
    )
    .map((r) => r.id);
  if (!ids.length) return 0;
  return (await prisma.radarVideo.updateMany({ where: { id: { in: ids } }, data: { matchedAt: null } })).count;
}

/** 몇 초 걸려서 화면은 기다리지 않게 뒤에서 — 실제로 작품이 붙는 건 다음 수집(매시간) 때 */
function requeueInBackground(alias: string) {
  waitUntil(
    requeueMentions(alias).then(
      () => {},
      (e) => console.error(`[radar] '${alias}' 다시 찾기 실패`, e)
    )
  );
}

/** 이 영상만 다른 작품으로. remember 를 주면 그 말(해시태그 등)도 앞으로 이 작품으로 */
export async function assignVideoWork(videoId: string, pick: WorkPick, remember?: string): Promise<void> {
  const workId = await ensureWork(pick);
  await prisma.radarVideo.update({
    where: { id: videoId },
    data: { workId, guessWorkId: null, matchScore: 9, matchedBy: '직접 지정', matchLocked: true, matchedAt: new Date() },
  });
  if (remember) await rememberAlias(remember, workId);
}

/** 이 말(해시태그 등)이 붙은 영상은 앞으로 이 작품으로 */
export async function rememberAlias(text: string, workId: string): Promise<void> {
  const alias = normalizeAlias(text);
  if (alias.length < 2) return;
  const prev = await prisma.radarAlias.findUnique({ where: { alias }, select: { workId: true } });
  await prisma.radarAlias.upsert({
    where: { alias },
    create: { alias, workId, source: 'manual' },
    update: { workId, personId: null, source: 'manual', blocked: false, blockReason: null, checkedAt: new Date() },
  });
  if (prev?.workId && prev.workId !== workId) await requeueAttached(alias, prev.workId);
  requeueInBackground(alias);
}

/** 이 영상은 작품 없음 (다시 찾지 않음) */
export async function unmatchVideo(videoId: string): Promise<void> {
  await prisma.radarVideo.update({
    where: { id: videoId },
    data: { workId: null, guessWorkId: null, matchScore: null, matchedBy: '직접 뺌', matchLocked: true, matchedAt: new Date() },
  });
}

/** 추정을 확정으로 */
export async function confirmGuess(videoId: string): Promise<void> {
  const v = await prisma.radarVideo.findUnique({ where: { id: videoId }, select: { guessWorkId: true } });
  if (!v?.guessWorkId) return;
  await prisma.radarVideo.update({
    where: { id: videoId },
    data: { workId: v.guessWorkId, guessWorkId: null, matchScore: 9, matchLocked: true, matchedAt: new Date() },
  });
}

/** 이 말은 작품 아님 — 그 말로 붙은 영상 전체를 다시 찾게 */
export async function blockAlias(text: string): Promise<number> {
  const alias = normalizeAlias(text);
  if (!alias) return 0;
  const row = await prisma.radarAlias.upsert({
    where: { alias },
    create: { alias, blocked: true, blockReason: '직접 막음', source: 'manual' },
    update: { blocked: true, blockReason: '직접 막음', source: 'manual' },
  });
  const n = await requeueAttached(alias, row.workId);
  requeueInBackground(alias);
  return n;
}

export async function unblockAlias(text: string): Promise<void> {
  const alias = normalizeAlias(text);
  // 'unblocked' — 자동 막기(learn.ts)가 다시 막지 않게. 'manual' 로 두면 막기 전에 잘못 붙어 있던 작품까지 직접 정한 것처럼 믿게 된다
  await prisma.radarAlias.updateMany({ where: { alias }, data: { blocked: false, blockReason: null, source: 'unblocked', checkedAt: new Date(0) } });
  requeueInBackground(alias);
}

/** 이 작품으로 붙게 한 말들 (잘못 잡힌 작품을 고칠 때) */
export async function workAliases(workId: string): Promise<{ text: string; count: number }[]> {
  const rows = await prisma.radarVideo.groupBy({
    by: ['matchedBy'],
    where: { workId, matchedBy: { not: null } },
    _count: { _all: true },
  });
  return rows
    .filter((r) => r.matchedBy && r.matchedBy !== '직접 지정')
    .map((r) => ({ text: r.matchedBy!, count: r._count._all }))
    .sort((a, b) => b.count - a.count);
}

export type MatchAdmin = {
  stats: { confident: number; guess: number; none: number; locked: number };
  guesses: { id: string; title: string; views: number; publishedAt: string; channel: string; guess: string; guessId: string; by: string | null; score: number | null }[];
  learned: { alias: string; work: string | null; checkedAt: string }[];
  blocked: { alias: string; reason: string | null; work: string | null }[];
};

/** 작품 인식 관리 화면 — 추정 목록, 배운 별칭, 막은 별칭 */
export async function matchAdmin(): Promise<MatchAdmin> {
  const since = new Date(Date.now() - 14 * 24 * H);
  const [confident, guess, none, locked, guesses, learned, blocked] = await Promise.all([
    prisma.radarVideo.count({ where: { publishedAt: { gt: since }, workId: { not: null } } }),
    prisma.radarVideo.count({ where: { publishedAt: { gt: since }, guessWorkId: { not: null } } }),
    prisma.radarVideo.count({ where: { publishedAt: { gt: since }, workId: null, guessWorkId: null, matchedAt: { not: null } } }),
    prisma.radarVideo.count({ where: { matchLocked: true } }),
    prisma.$queryRaw<{ id: string; title: string; views: number; publishedAt: Date; channel: string; guess: string; guessId: string; by: string | null; score: number | null }[]>`
      SELECT v.id, v.title, v.views, v."publishedAt", COALESCE(c."displayName", c."externalId") AS channel,
        w.title AS guess, w.id AS "guessId", v."matchedBy" AS by, v."matchScore" AS score
      FROM "RadarVideo" v JOIN "Channel" c ON c.id = v."channelId" JOIN "RadarWork" w ON w.id = v."guessWorkId"
      WHERE v."publishedAt" > ${since}
      ORDER BY v.views DESC LIMIT 60`,
    prisma.$queryRaw<{ alias: string; work: string | null; checkedAt: Date }[]>`
      SELECT a.alias, w.title AS work, a."checkedAt" FROM "RadarAlias" a LEFT JOIN "RadarWork" w ON w.id = a."workId"
      WHERE a.source IN ('learned', 'manual') AND NOT a.blocked ORDER BY a."checkedAt" DESC LIMIT 80`,
    prisma.$queryRaw<{ alias: string; reason: string | null; work: string | null }[]>`
      SELECT a.alias, a."blockReason" AS reason, w.title AS work FROM "RadarAlias" a LEFT JOIN "RadarWork" w ON w.id = a."workId"
      WHERE a.blocked ORDER BY a."checkedAt" DESC LIMIT 80`,
  ]);
  return {
    stats: { confident, guess, none, locked },
    guesses: guesses.map((g) => ({ ...g, publishedAt: g.publishedAt.toISOString() })),
    learned: learned.map((l) => ({ ...l, checkedAt: l.checkedAt.toISOString() })),
    blocked,
  };
}
