/**
 * 하락 진단의 판정 — 내 채널만 떨어졌나, 같은 팩이 다 떨어졌나. 화면에서도 쓰므로 DB 를 부르지 않는다.
 *
 * 재는 법: 최근 9일에 올린 영상의 보통 조회(기하평균 — 한 편이 터져도 덜 흔들린다) ÷ 그 전 4주 영상의 보통 조회. 최근 영상은 조회가
 * 아직 덜 쌓여 누구나 1보다 낮게 나오므로, 같은 팩의 비슷한 채널들을 같은 때 같은 방법으로 재서 그 보통값과 견준다 (rel).
 * 영상 몇 편은 우연히도 두 배씩 흔들린다 — 편수와 들쭉날쭉한 정도로 따져(sure) 우연이라 보기 어려울 때만 하락·상승이라 하고, 애매하면 「지켜보기」.
 * 팩 전체가 떨어졌는지는 채널 총 조회수의 하루 증가로 따로 본다 (market = 최근 7일 ÷ 그 전 14일).
 */

export type Form = 'long' | 'shorts';
export type TrendKey = 'only_me' | 'both' | 'market' | 'idle' | 'maybe' | 'up' | 'ok' | 'few';

export const TREND_LABEL: Record<TrendKey, string> = {
  only_me: '나만 하락',
  both: '같이 하락, 내가 더',
  market: '팩 전체 하락',
  idle: '업로드 쉼',
  maybe: '지켜보기',
  up: '나만 상승',
  ok: '팩과 비슷',
  few: '자료 부족',
};
/** 봐야 할 순서 */
export const TREND_ORDER: TrendKey[] = ['only_me', 'both', 'idle', 'market', 'maybe', 'up', 'ok', 'few'];

export const TREND_NEXT: Record<TrendKey, string> = {
  only_me: '시장은 그대로이니 내 쪽을 볼 때 — 아래 잘 된 것·안 된 것의 소재와 제목, 바뀐 업로드 습관부터 견줘 보세요.',
  both: '소재 자체가 식는 중인데 나는 더 떨어짐 — 같은 팩에서 아직 통하는 영상을 보고 소재를 옮겨 보세요.',
  market: '내 잘못이 아니라 팩 전체가 식는 중 — 형식은 두고, 지금 통하는 소재로 갈아타는 쪽.',
  idle: '떨어진 게 아니라 최근에 올린 영상이 없음 — 다시 올리면 비교가 됩니다.',
  maybe: '팩보다 낮아 보이지만 영상 몇 편의 우연일 수 있음 — 서너 편 더 올린 뒤에도 그대로면 그때 바꾸세요.',
  up: '팩보다 잘 나가는 중 — 최근 잘 된 영상과 같은 소재·형식을 이어서.',
  ok: '팩 흐름대로 가는 중.',
  few: '위에 적힌 게 채워지면 판정합니다.',
};

export const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 최근 = 올린 지 1.5~9일, 그 전 = 9~35일. 막 올린 영상(1.5일 안)은 조회가 너무 덜 쌓여 뺀다 */
export const AGE = { min: 1.5, split: 9, max: 35 };
const NEED = { recent: 3, before: 4, peers: 12 };
/** 이보다 조회가 작으면 한두 명 차이로 비율이 크게 흔들린다 */
const FLOOR = 300;
/** 차이가 우연한 흔들림의 이만큼은 돼야 하락·상승이라 한다 (모의 실험: 변화 없는 채널을 하락이라 할 확률 5% 안팎) */
const SURE = 1.9;

export type Sample = { views: number; ageDays: number };
/** ratio 최근 ÷ 그 전 (기하평균) · se 그 로그값의 흔들림 · recent/before 는 화면에 보여 줄 중앙값 */
export type Ratio = { ratio: number | null; se: number; recent: number; before: number; nRecent: number; nBefore: number };

const avg = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);

export function ratioOf(vs: Sample[]): Ratio {
  const r = vs.filter((v) => v.ageDays >= AGE.min && v.ageDays < AGE.split).map((v) => v.views);
  const b = vs.filter((v) => v.ageDays >= AGE.split && v.ageDays <= AGE.max).map((v) => v.views);
  const shape = { recent: Math.round(median(r)), before: Math.round(median(b)), nRecent: r.length, nBefore: b.length };
  if (r.length < NEED.recent || b.length < NEED.before || shape.before <= 0) return { ratio: null, se: 0, ...shape };
  const log = (xs: number[]) => xs.map((x) => Math.log(x + 1));
  const [lr, lb] = [log(r), log(b)];
  const [mr, mb] = [avg(lr), avg(lb)];
  const sq = (xs: number[], m: number) => xs.reduce((a, x) => a + (x - m) ** 2, 0);
  // 몇 편뿐이면 우연히 고르게 나와 흔들림이 작게 잡힌다 — 쇼츠·롱폼의 보통 흔들림(0.6)보다 작게는 보지 않는다
  const sd = Math.max(0.6, Math.sqrt((sq(lr, mr) + sq(lb, mb)) / (r.length + b.length - 2)));
  return { ratio: Math.exp(mr - mb), se: sd * Math.sqrt(1 / r.length + 1 / b.length), ...shape };
}

/** 하루 조회 변화 — 총 조회수 기록(오래된 → 최신, 빠진 날은 null)에서 최근 7일 하루 평균 ÷ 그 전 최대 14일 하루 평균 */
export function dailyChange(hist: (number | null)[]): { ratio: number; now: number; before: number } | null {
  const n = hist.length;
  const at = (i: number) => (i >= 0 && i < n ? hist[i] : null);
  const last = at(n - 1);
  const week = at(n - 8);
  if (last == null || week == null) return null;
  // 그 전 구간은 14일이 좋지만, 기록이 짧거나 그날이 비었으면 7일까지 줄인다
  for (let d = 14; d >= 7; d--) {
    const start = at(n - 8 - d);
    if (start == null) continue;
    const now = Math.max(0, last - week) / 7;
    const before = Math.max(0, week - start) / d;
    return before > 0 ? { ratio: now / before, now: Math.round(now), before: Math.round(before) } : null;
  }
  return null;
}

export type TrendVerdict = {
  key: TrendKey;
  why: string;
  /** 같은 팩 대비 — 1이면 팩과 같음, 0.6이면 40% 낮음 */
  rel: number | null;
  /** 비슷한 채널 중 내 위치 (0=맨 아래, 1=맨 위) */
  rank: number | null;
};

const pct = (r: number) => `${r >= 1 ? '+' : '−'}${Math.abs(Math.round((r - 1) * 100))}%`;

export function judge(o: {
  mine: Ratio;
  /** 같은 팩 비슷한 채널들의 같은 비율 */
  peers: number[];
  /** 팩 채널들의 하루 조회 변화 중앙값 */
  market: number | null;
  /** 마지막으로 올린 지 며칠 (한 번도 없으면 null) */
  lastUploadDays: number | null;
}): TrendVerdict {
  const { mine, peers, market } = o;
  const none = { rel: null, rank: null };
  if (o.lastUploadDays == null) return { key: 'idle', why: '최근 35일에 올린 영상이 없음', ...none };
  if (o.lastUploadDays >= AGE.split) return { key: 'idle', why: `마지막 업로드가 ${Math.floor(o.lastUploadDays)}일 전`, ...none };
  if (mine.ratio == null) {
    const lack = [mine.nRecent < NEED.recent && `최근 9일 ${mine.nRecent}편 (${NEED.recent}편 필요)`, mine.nBefore < NEED.before && `그 전 4주 ${mine.nBefore}편 (${NEED.before}편 필요)`];
    return { key: 'few', why: `견줄 영상이 모자람 — ${lack.filter(Boolean).join(' · ') || '그 전 영상의 조회가 0'}`, ...none };
  }
  if (mine.before < FLOOR && mine.recent < FLOOR) return { key: 'few', why: `영상 조회가 아직 ${FLOOR}회 미만이라 오르내림을 말하기 이름`, ...none };
  if (peers.length < NEED.peers) return { key: 'few', why: `견줄 채널이 ${peers.length}곳뿐 (12곳 필요) — 비교할 팩을 더해 보세요`, ...none };

  const rel = mine.ratio / Math.max(0.01, median(peers));
  const below = peers.filter((p) => p < mine.ratio!).length;
  const rank = below / peers.length;
  const marketText = market == null ? '' : Math.abs(market - 1) < 0.05 ? '팩 하루 조회는 그대로' : `팩 하루 조회 ${pct(market)}`;
  const marketDown = market != null && market <= 0.85;
  // 차이가 우연한 흔들림의 몇 배인가
  const sure = Math.log(rel) / mine.se;
  const down = rel <= 0.65 && rank <= 0.25 && sure <= -SURE;
  const up = rel >= 1.5 && rank >= 0.75 && sure >= SURE;
  const maybe = !down && rel <= 0.65;
  const place = down ? `비슷한 ${peers.length}곳 중 뒤에서 ${below + 1}번째` : up ? `비슷한 ${peers.length}곳 중 앞에서 ${peers.length - below + 1}번째` : `비슷한 ${peers.length}곳과 견줌`;
  const why = [`같은 팩보다 ${pct(rel)}`, place, marketText].filter(Boolean).join(' · ');
  const key: TrendKey = down ? (marketDown ? 'both' : 'only_me') : up ? 'up' : marketDown ? 'market' : maybe ? 'maybe' : 'ok';
  return { key, why, rel, rank };
}

/** 카테고리(직접 적은 말) → 견줄 채널팩. 위에서부터 먼저 맞는 것 */
const PACK_RULES: [RegExp, string[]][] = [
  [/정치.*(보수|우파)/, ['정치 | 보수', '정치']],
  [/정치.*(진보|좌파)/, ['정치 | 진보', '정치']],
  [/정치|시사/, ['정치', '정치 | 보수', '정치 | 진보']],
  [/국뽕|다문화|국제커플|중혐/, ['국뽕']],
  [/롤|고전파|리그오브/, ['게임 | 롤']],
  [/로블록스/, ['게임 | 로블록스']],
  [/마크|마인크래프트/, ['게임 | 마크']],
  [/게임/, ['게임']],
  [/해축|해외축구/, ['해축', '스포츠']],
  [/스포츠|축구|야구|농구/, ['스포츠', '해축', '스포츠 | 커뮤']],
  [/블랙박스|교통|도로/, ['블랙박스']],
  [/동물/, ['해짜 | 동물', 'AI | 동물']],
  [/팬튜브|아이돌/, ['아이돌 팬튜브', '셀럽 팬튜브']],
  [/시니어.*연예|연예.*시니어/, ['시니어 | 연예이슈', '연예 이슈']],
  [/연예|셀럽/, ['연예 이슈', '셀럽 팬튜브', '랭킹형']],
  [/랭킹/, ['랭킹형']],
  [/코미디|개그|콩트/, ['스케치코미디', '커뮤형']],
  [/감동/, ['감동', '감동사연']],
  [/사연|썰/, ['사이다사연', '감동사연', '가족사연']],
  [/영화|드라마|영드/, ['영드짜', '영드짜 | 커뮤형']],
  [/예능/, ['한국 예능']],
  [/쇼핑|꿀템/, ['쇼핑 쇼츠']],
  [/여행/, ['여행']],
];

export function guessPacks(category: string | null | undefined): string[] {
  const c = (category ?? '').replace(/\s+/g, '');
  return c ? (PACK_RULES.find(([re]) => re.test(c))?.[1] ?? []) : [];
}

export type TrendVideo = { id: string; title: string; views: number; ageDays: number };
export type TrendRow = {
  id: string;
  name: string;
  category: string | null;
  form: Form | null;
  packs: string[];
  /** 팩을 직접 고른 채널인가 (아니면 카테고리로 짐작) */
  packsChosen: boolean;
  verdict: TrendVerdict;
  mine: Ratio | null;
  peers: number;
  market: number | null;
  /** 내 채널 총 조회의 하루 변화 — 기록이 15일 쌓인 뒤부터 */
  daily: { ratio: number; now: number; before: number } | null;
  /** 내 채널 조회 기록이 며칠 쌓였나 */
  historyDays: number;
  subscribers: number | null;
  /** 업로드 습관에서 눈에 띄게 바뀐 것 */
  changes: string[];
  best: TrendVideo[];
  worst: TrendVideo[];
  /** 같은 팩에서 최근 9일에 자기 평소보다 크게 터진 영상 */
  peerHits: (TrendVideo & { channel: string; times: number })[];
};
export type TrendBoard = { generatedAt: string; rows: TrendRow[]; errors: string[] };
