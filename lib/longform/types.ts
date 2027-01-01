/**
 * 롱폼 대시보드 자료 모양 — PC 수집기(D:\radar-local\longform\lf.py)가 하루 한 번 만든다.
 * 이름이 짧은 것은 한 번에 수천 줄을 보내기 때문이다.
 */
export type Country = 'ALL' | 'KR' | 'US' | 'JP';

export type LfVideo = {
  /** 영상 · 채널 ID */
  i: string;
  c: string;
  t: string;
  /** 조회수 · 평소 대비 배수 · 올린 뒤 시간당 · 최근 하루 시간당 */
  v: number;
  x: number;
  h: number;
  h24: number | null;
  /** 올린 시각(초) · 길이(초) */
  p: number;
  d: number;
  /** 처음 급상승으로 잡힌 날 · 며칠째 연속 · 전날 배수 */
  fd: string;
  k: number;
  px: number | null;
};

export type LfChannel = {
  n: string | null;
  h: string | null;
  t: string | null;
  r: string[];
  /** 구독자 · 앞 기록의 구독자와 그 날짜 */
  s: number | null;
  ps: number | null;
  pd: string | null;
  /** 제작 방식 · AI 여부 · 주제 */
  f: string[];
  ai: string | null;
  tp: string[];
  /** 분류했는지 · 얼굴 없는 채널 · 적합 · 가내수공업 */
  j: 0 | 1;
  fl: 0 | 1 | null;
  fit: 0 | 1;
  sm: 0 | 1;
  /** 최근 롱폼 평균 · 중간값(평소 조회수) · 평균÷구독자 · 인기 5개 중간값÷구독자 · 인기 5개 중간값 */
  a: number;
  m: number;
  x: number | null;
  o: number | null;
  pm: number;
  l: number | null;
  /** 급상승 영상 수 · 처음 찾은 날 */
  nr: number;
  fs: string;
};

export type LfStat = {
  analyzed: number;
  new: number;
  longform: number;
  faceless: number;
  fit: number;
  rising: number;
  risingCh: number;
  small: number;
  judged: number;
};

export type LfSettings = {
  mult: number;
  min_views: number;
  max_age: number;
  min_base: number;
  likes_per_1000: number;
  ch_ratio: number;
  ch_min: number;
  ch_active: number;
  base_videos: number;
  min_sec: number;
  stale: number;
};

/** [낱말, 최근 7일 횟수, 그 전 7일 횟수, 증감 %, 조회수] */
export type LfKeyword = [string, number, number, number | null, number];
/** [주제, 채널 수, 올린 채널 수, 영상 수, 조회수] */
export type LfTopic = [string, number, number, number, number];

export type LfDay = {
  day: string;
  at: string;
  settings: LfSettings;
  stat: Record<Country, LfStat>;
  videos: LfVideo[];
  channels: Record<string, LfChannel>;
  /** 'KR0' = 한국 전체, 'KR1' = 한국 적합 채널만 */
  keywords: Record<string, LfKeyword[]>;
  /** 'KR0:7' = 한국 · 전체 · 최근 7일 */
  topics: Record<string, LfTopic[]>;
};

export type LfIndex = { days: string[]; latest: string; hist: ({ d: string } & Record<Country, LfStat>)[] };

export type LfDetail = {
  created: number | null;
  nv: number | null;
  views: number | null;
  desc: string;
  country: string | null;
  /** [날짜, 구독자, 누적 조회수] */
  hist: [string, number | null, number | null][];
  bn: number | null;
  why: [string | null, string | null, string | null];
  ja: number | null;
  kw: [string, number][];
  week: number | null;
  len: number | null;
  eng: number;
  /** [ID, 제목, 올린 시각, 길이, 조회수, 좋아요, 댓글] 최신순 */
  v: [string, string, number, number, number, number | null, number | null][];
};

export const COUNTRY_LABEL: Record<Country, string> = { ALL: '전체', KR: '한국', US: '미국', JP: '일본' };
export const AI_LABEL: Record<string, string> = { ai_suspected: 'AI 제작 추정', not_ai: '직접 제작', unclear: '판단 보류' };
export const FORMATS = ['게임 플레이', '사람 내레이션+자료화면', '실사 촬영', '아바타/캐릭터', '애니메이션', '영상 클립 편집', '음악/플레이리스트', '이미지 슬라이드', '텍스트 중심', '화면 녹화', 'AI 더빙+자료화면', 'AI 이미지/영상', '기타'];
export const TOPICS = ['건강', '게임', '경제/시사', '과학/지식', '동물', '미스터리', '부동산', '생활 정보', '스포츠', '시니어 사연', '썰/사연', '야담/민담', '여행', '역사', '연예/이슈', '영화/드라마 리뷰', '요리', '육아/교육', '음악', '자기계발', '자동차', '재테크', '종교/명상', 'IT/테크', '기타'];
