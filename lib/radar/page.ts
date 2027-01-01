import { prisma } from '@/lib/db';
import type { RadarData } from './types';
import { getRadarData } from './works';

const EMPTY: RadarData = {
  collectedAt: new Date(0).toISOString(),
  monitoredChannels: 0,
  sources: [],
  summary: { surgingShorts: 0, risingWorks: 0, honeyPots: 0, crowded: 0, matchRate: 0 },
  rising: [],
  crowded: [],
  unmatched: [],
};

export type PageData = { data: RadarData; folders: { id: string; name: string }[] };

/** 화면을 열 때 필요한 것 — PC 에서만 계산한다 */
export async function pageData(): Promise<PageData> {
  const folders = await prisma.folder
    .findMany({
      where: { channels: { some: { platform: 'YOUTUBE' } } },
      select: { id: true, name: true },
      orderBy: [{ watched: 'desc' }, { sortOrder: 'asc' }],
    })
    .catch(() => []);
  const data = await getRadarData('3d').catch(() => EMPTY);
  // 시스템 폴더(__로 시작)는 뺀다 — Prisma startsWith 는 '_' 를 LIKE 와일드카드로 넘겨서 JS 에서 거른다
  return { data, folders: folders.filter((f) => !f.name.startsWith('__')) };
}
