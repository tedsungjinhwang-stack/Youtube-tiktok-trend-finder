/** 「들어갈까」 판정에 쓰는 작품별 수치 — 한국어 채널 쇼츠, 최근 28일 (판정 규칙은 verdict.ts) */

import { prisma } from '@/lib/db';
import { KO_TITLE_RATIO } from './lang';
import { HIT_VIEWS, type EntryStats } from './verdict';

/** 공식 채널 팩 — 조회(수요)로는 세지만 경쟁 채널 수에서는 뺀다 */
export const OFFICIAL_PACKS = ['방송사 채널팩', '뉴스공식', '대기업'];

export const NO_ENTRY: EntryStats = { n7: 0, ch7: 0, hit7: 0, hit14: 0, n14: 0, ch14: 0, median: null, weekly: 0 };

export type EntryRow = { n7: number; ch7: number; hit7: number; hit14: number; n14: number; ch14: number; median: number | null; older: number };
export const toEntryStats = (r: EntryRow): EntryStats => ({
  n7: r.n7,
  ch7: r.ch7,
  hit7: r.hit7,
  hit14: r.hit14,
  n14: r.n14,
  ch14: r.ch14,
  median: r.median == null ? null : Math.round(r.median),
  weekly: Math.round((r.older / 3) * 10) / 10,
});

export async function entryByWork(ids: string[]): Promise<Map<string, EntryStats>> {
  if (!ids.length) return new Map();
  const rows = await prisma.$queryRaw<(EntryRow & { workId: string })[]>`
    WITH v AS (
      SELECT v."workId", v.views, v."channelId", f.name = ANY(${OFFICIAL_PACKS}::text[]) AS official,
        v."publishedAt" > NOW() - INTERVAL '7 days' AS d7,
        v."publishedAt" > NOW() - INTERVAL '14 days' AS d14,
        v."publishedAt" <= NOW() - INTERVAL '1 day' AS settled
      FROM "RadarVideo" v JOIN "Channel" c ON c.id = v."channelId" JOIN "Folder" f ON f.id = c."folderId"
      WHERE v."workId" = ANY(${ids}::text[]) AND v."publishedAt" > NOW() - INTERVAL '28 days' AND COALESCE(v."isShorts", true)
        AND (c."displayName" ~ '[가-힣]' OR c."koRatio" >= ${KO_TITLE_RATIO})
    )
    SELECT "workId",
      COUNT(*) FILTER (WHERE d7)::int AS n7,
      COUNT(DISTINCT "channelId") FILTER (WHERE d7 AND NOT official)::int AS ch7,
      COUNT(DISTINCT "channelId") FILTER (WHERE d7 AND views >= ${HIT_VIEWS}::int)::int AS hit7,
      COUNT(DISTINCT "channelId") FILTER (WHERE d14 AND views >= ${HIT_VIEWS}::int)::int AS hit14,
      COUNT(*) FILTER (WHERE d14 AND settled)::int AS n14,
      COUNT(DISTINCT "channelId") FILTER (WHERE d14 AND settled)::int AS ch14,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY views) FILTER (WHERE d14 AND settled)::float8 AS median,
      COUNT(*) FILTER (WHERE NOT d7)::int AS older
    FROM v GROUP BY 1`;
  return new Map(rows.map((r) => [r.workId, toEntryStats(r)]));
}
