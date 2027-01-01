/**
 * 꿀통레이더 글자판 — PC 레이더의 결과만 골라 웹(새로이 대시보드)에 보낼 작은 자료로 만든다 (2027-01-02,
 * 사용자 「꿀통레이더 그냥 텍스트만 우리 새로이 대시보드에」「로컬에서 다 돌리고 결과값만 조회」).
 * 웹은 이 한 줄(TrendCache 'radar:web-text')만 읽는다. 그림·측정 기록은 보내지 않는다.
 */
import { getHotVideos, type HotWindow } from './queries';
import { getGolden } from './tabs';
import { ENTRY_LABEL } from './verdict';
import { CATEGORY_LABEL, isHoneyPot, type WorkRef } from './types';
import { getRadarData } from './works';

/** id 영상 · t 제목 · c 채널 · v 조회 · g 늘어난 조회 · h 시간당 · x 평소 대비 · p 올린 시각 · f 채널팩 · w 작품 */
export type TextHot = { id: string; t: string; c: string; v: number; g: number | null; h: number | null; x: number | null; p: string; f: string; w: string | null };
export type TextWork = {
  t: string;
  y: string;
  k: string;
  tag: string;
  air: boolean;
  /** 다루는 채널 수 · 쇼츠 수 · 최고 조회 · 평균 조회 · 변화 % */
  ch: number;
  n: number | null;
  mx: number | null;
  avg: number | null;
  tr: number | null;
  /** 들어갈까 판정과 이유 */
  e: string | null;
  why: string | null;
  cast: string;
  /** 대표 영상 */
  id: string | null;
  vt: string | null;
};
export type RadarText = {
  at: string;
  channels: number;
  hot: Record<'shorts:6' | 'shorts:24' | 'shorts:48' | 'long:24' | 'long:48', TextHot[]>;
  rising: TextWork[];
  honey: TextWork[];
  crowded: TextWork[];
  golden: { k: string; kind: 'work' | 'person'; v: number | null; n: number; ch: number; s: number | null }[];
};

const base = (w: WorkRef) => ({ t: w.title, y: w.year, k: CATEGORY_LABEL[w.category], tag: w.tags.slice(0, 2).join('·'), air: !!w.onAir });

export async function buildRadarText(): Promise<RadarText> {
  const hot = async (format: 'shorts' | 'long', window: HotWindow): Promise<TextHot[]> =>
    (await getHotVideos({ format, window, sort: 'rising', excludeWhale: false })).items.slice(0, 60).map((v) => ({
      id: v.id,
      t: v.title,
      c: v.channelName,
      v: v.views,
      g: v.gain,
      h: v.perHour == null ? null : Math.round(v.perHour),
      x: v.multiple == null ? null : Math.round(v.multiple * 10) / 10,
      p: v.publishedAt,
      f: v.folder,
      w: v.work,
    }));
  const s6 = await hot('shorts', 6);
  const s24 = await hot('shorts', 24);
  const s48 = await hot('shorts', 48);
  const l24 = await hot('long', 24);
  const l48 = await hot('long', 48);
  const works = await getRadarData('3d');
  const golden = await getGolden();

  const honey = new Map<string, TextWork>();
  for (const r of works.rising) {
    for (const x of r.related) {
      if (!isHoneyPot(x) || honey.has(x.key)) continue;
      honey.set(x.key, {
        ...base(x), ch: x.channels, n: null, mx: x.maxViews, avg: null, tr: null, e: x.entry ? ENTRY_LABEL[x.entry.key] : null, why: x.entry?.why ?? null,
        cast: x.via.join(', '), id: x.topShorts[0]?.videoId ?? null, vt: x.topShorts[0]?.title ?? null,
      });
    }
  }
  return {
    at: works.collectedAt,
    channels: works.monitoredChannels,
    hot: { 'shorts:6': s6, 'shorts:24': s24, 'shorts:48': s48, 'long:24': l24, 'long:48': l48 },
    rising: works.rising.map((w) => ({
      ...base(w), ch: w.channels, n: w.recentShorts, mx: w.maxViews, avg: null, tr: null, e: w.entry ? ENTRY_LABEL[w.entry.key] : null, why: w.entry?.why ?? null,
      cast: w.cast.slice(0, 4).join(', '), id: w.topShort.videoId, vt: w.topShort.title,
    })),
    honey: [...honey.values()].sort((a, b) => (b.mx ?? 0) - (a.mx ?? 0)).slice(0, 80),
    crowded: works.crowded.map((w) => ({
      ...base(w), ch: w.channels, n: w.recentShorts, mx: null, avg: w.avgViews, tr: w.trend, e: w.entry ? ENTRY_LABEL[w.entry.key] : null, why: w.entry?.why ?? null, cast: '', id: null, vt: null,
    })),
    golden: golden.rows.filter((g) => g.volume != null).slice(0, 80).map((g) => ({ k: g.keyword, kind: g.kind, v: g.volume, n: g.shorts7d, ch: g.channels7d, s: g.score })),
  };
}
