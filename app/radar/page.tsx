import { prisma } from '@/lib/db';
import type { RadarData } from '@/lib/radar/types';
import { getRadarData } from '@/lib/radar/works';
import { RadarClient } from './radar-client';
import { MovedToPc, RADAR_ON_PC } from '@/components/moved-to-pc';
import { readRadarText } from '@/lib/longform/store';
import type { RadarText } from '@/lib/radar/webText';
import { RadarTextView } from './text-view';

export const dynamic = 'force-dynamic';
// 화면의 서버 액션(편성표·황금키워드 등 외부 조회)도 이 시간 안에서 돈다
export const maxDuration = 60;

const EMPTY: RadarData = {
  collectedAt: new Date(0).toISOString(),
  monitoredChannels: 0,
  sources: [],
  summary: { surgingShorts: 0, risingWorks: 0, honeyPots: 0, crowded: 0, matchRate: 0 },
  rising: [],
  crowded: [],
  unmatched: [],
};

/** 꿀통레이더 — 수집기(lib/radar/collect)가 모은 감시 채널 영상과 작품 인식(lib/radar/match)으로 */
export default async function Page() {
  // 웹에서는 PC 가 매시간 보내 둔 글자판만 보여 준다 (아직 없으면 PC 주소 안내)
  if (RADAR_ON_PC) {
    const text = await readRadarText<RadarText>();
    return text ? <RadarTextView data={text} /> : <MovedToPc path="/radar" />;
  }
  const folders = await prisma.folder
    .findMany({
      where: { channels: { some: { platform: 'YOUTUBE' } } },
      select: { id: true, name: true },
      orderBy: [{ watched: 'desc' }, { sortOrder: 'asc' }],
    })
    .catch(() => []);
  const data = await getRadarData('3d').catch(() => EMPTY);
  // 시스템 폴더(__로 시작)는 뺀다 — Prisma startsWith 는 '_' 를 LIKE 와일드카드로 넘겨서 JS 에서 거른다
  return <RadarClient data={data} folders={folders.filter((f) => !f.name.startsWith('__'))} />;
}
