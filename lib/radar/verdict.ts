/**
 * 「들어갈까」 판정 — 작품·인물마다 수요(조회가 반복해서 나오나)와 경쟁(지금 다루는 채널 수)으로 네 가지로 가른다.
 *
 *              경쟁 적음              경쟁 많음
 *  수요 강함   빨리                   다르게 (같은 걸 또 만들면 묻힌다)
 *  수요 약함   싸게 시험              넘기기
 *
 * 수요는 최고 조회 하나가 아니라 「서로 다른 채널에서 반복해서 나오나」로 본다 (한 편만 튄 건 반짝일 수 있다).
 * 기준값은 우리 감시 채널 분포로 잡았다 (2026-12-23): 최근 14일 작품 상위 1/4 의 영상 중앙값이 약 4만,
 * 최근 7일 다룬 채널은 절반이 3곳 이하. 인물은 이름을 건 채널이 절반쯤 5곳 안팎.
 * 화면(클라이언트)과 서버가 같이 쓴다 — DB 는 entry.ts 가 읽는다.
 */

/** 「터졌다」로 세는 조회 */
export const HIT_VIEWS = 100_000;
/** 영상 중앙값이 이보다 높으면 수요가 강한 것 */
const STRONG_MEDIAN = 50_000;
/** 영상 중앙값이 이보다 낮고 10만+ 도 없으면 경쟁이 적어도 넘긴다 */
const WEAK_MEDIAN = 10_000;
/** 경쟁이 적다고 보는 채널 수 (이하) */
const FEW_CHANNELS = { work: 3, person: 5 } as const;

export type EntryStats = {
  /** 최근 7일 쇼츠 수 · 다룬 채널 수 (방송사·뉴스 공식 채널은 경쟁에서 뺌) */
  n7: number;
  ch7: number;
  /** 10만+ 가 나온 채널 수 — 최근 7일 · 14일 */
  hit7: number;
  hit14: number;
  /** 최근 14일(올린 지 하루 넘은) 영상 수 · 채널 수 · 조회 중앙값 */
  n14: number;
  ch14: number;
  median: number | null;
  /** 그 전 3주의 주당 쇼츠 수 */
  weekly: number;
};

export type EntryKey = 'fast' | 'differ' | 'test' | 'skip' | 'hold';
export type FreshKey = 'flood' | 'many' | 'rare' | 'new';
export type EntryVerdict = { key: EntryKey; why: string; fresh: FreshKey | null };

export const ENTRY_LABEL: Record<EntryKey, string> = {
  fast: '빨리',
  differ: '다르게',
  test: '싸게 시험',
  skip: '넘기기',
  hold: '판정 보류',
};
/** 칩에 마우스를 올렸을 때 — 무엇을 하라는 뜻인지 */
export const ENTRY_HINT: Record<EntryKey, string> = {
  fast: '여러 채널에서 조회가 반복해서 나오는데 다루는 채널은 적습니다 — 지금 바로',
  differ: '조회는 나오지만 이미 여러 채널이 다룹니다 — 같은 장면·제목이면 묻히니 각도를 바꿔서',
  test: '아직 확실하지 않습니다 — 품을 적게 들여 한 편만 올려 보고 판단',
  skip: '조회가 안 나오거나 식는 중 — 다른 소재로',
  hold: '영상이 너무 적어 아직 판단할 수 없습니다',
};
export const FRESH_LABEL: Record<FreshKey, string> = {
  flood: '갑자기 쏟아지는 중',
  many: '계속 많이 나옴',
  rare: '요즘 뜸함',
  new: '이번 주 처음 나옴',
};

const man = (n: number) => (n >= 100_000_000 ? `${(n / 100_000_000).toFixed(1)}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString('ko-KR')}만` : Math.round(n).toLocaleString('ko-KR'));

/** 요즘 얼마나 나온 소재인가 — 최근 7일 쇼츠 수를 그 전 3주의 주당 평균과 비교 */
export function freshness(s: EntryStats): FreshKey | null {
  if (s.n7 === 0) return s.weekly > 0 ? 'rare' : null;
  if (s.weekly === 0) return 'new';
  if (s.n7 >= 5 && s.n7 >= s.weekly * 1.7) return 'flood';
  if (s.weekly >= 3 && s.n7 <= s.weekly * 0.5) return 'rare';
  return s.n7 >= 10 ? 'many' : null;
}

export function entryVerdict(s: EntryStats, o: { kind?: 'work' | 'person'; /** 예전(35일 안·과거 트래픽) 최고 조회 */ pastMax?: number } = {}): EntryVerdict {
  const fresh = freshness(s);
  const v = (key: EntryKey, why: string): EntryVerdict => ({ key, why, fresh });
  const few = s.ch7 <= FEW_CHANNELS[o.kind ?? 'work'];
  const rival = s.ch7 === 0 ? '최근 7일 다룬 채널 없음' : `최근 7일 채널 ${s.ch7}곳`;
  if (s.n14 === 0 && s.n7 === 0) {
    return (o.pastMax ?? 0) >= 300_000
      ? v('test', `예전엔 최고 ${man(o.pastMax!)}까지 갔는데 최근 2주는 아무도 안 올림 — 한 편으로 확인`)
      : v('hold', '최근 2주 쇼츠가 없음');
  }
  const strong = s.hit14 >= 2 || ((s.median ?? 0) >= STRONG_MEDIAN && s.n14 >= 3 && s.ch14 >= 2);
  if (strong) {
    const demand = s.hit14 >= 2 ? `2주 동안 ${s.hit14}곳에서 10만+` : `영상 중앙값 ${man(s.median ?? 0)}`;
    // 이번 주에도 여러 편 올렸는데 10만+ 가 하나도 없다 = 식는 중 (안 올려서 없는 것과 구분)
    const cooling = s.hit7 === 0 && s.n7 >= 3;
    if (few) return cooling ? v('test', `${demand}, 그런데 이번 주 ${s.n7}편 중엔 10만+ 없음 · ${rival}`) : v('fast', `${demand} · ${rival}`);
    return cooling ? v('skip', `${rival}이 몰렸는데 이번 주 ${s.n7}편 중 10만+ 없음`) : v('differ', `${demand} · ${rival}`);
  }
  if (!few) return v('skip', `${rival}인데 10만+ 는 ${s.hit14 ? '한 곳뿐' : '없음'}${s.median != null ? ` · 중앙값 ${man(s.median)}` : ''}`);
  if (s.hit14 === 1) return v('test', `10만+ 가 아직 한 곳에서만 나옴 · ${rival}`);
  if (s.n14 < 3 || s.median == null) return v('hold', `쇼츠가 ${Math.max(s.n14, s.n7)}편뿐이라 판단하기 이름`);
  if (s.median >= WEAK_MEDIAN) return v('test', `영상 중앙값 ${man(s.median)} · ${rival}`);
  return v('skip', `경쟁은 적지만 조회도 안 나옴 (중앙값 ${man(s.median)})`);
}
