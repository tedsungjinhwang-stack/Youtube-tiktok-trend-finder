import type { HotSort, HotWindow } from '@/lib/radar/queries';
import type { WorkCategory } from '@/lib/radar/types';

/** 꿀통레이더 사이드 메뉴와 채널팩 화면 — 화면과, 웹에 미리 보낼 목록(lib/radar/webCalls)이 같이 쓴다 */

export type HotPreset = {
  title: string;
  subtitle: string;
  /** 이 채널팩들만 */
  folders?: string[];
  format?: 'shorts' | 'long';
  sort?: HotSort;
  window?: HotWindow;
  /** 화면 위 안내 */
  note?: string;
};

export const HOT_DEFAULT: HotPreset = {
  title: '터진 영상',
  subtitle: '감시 채널 전체에서 지금 조회가 빠르게 느는 영상 — 남들보다 먼저 보고 선점',
};

export type ViewKey = string;
export type NavItem = {
  key: ViewKey;
  label: string;
  /** 분류 메뉴 — 누르면 '막 뜨는 작품' 화면을 이 분류로 거른다 */
  category?: WorkCategory[];
  /** 분류 화면 아래 「이 채널팩에서 터진 쇼츠」 — TMDB 에 없는 것(유튜브 예능 등)까지 팩 기준으로 + AI 분석 */
  packs?: { folders: string[]; note: string };
};

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: '',
    items: [
      { key: 'home', label: '홈' },
      { key: 'brief', label: 'AI 종합 분석' },
      { key: 'ranking', label: '채널 순위' },
      { key: 'hot', label: '터진 영상' },
      { key: 'rookies', label: '신규 발굴' },
      { key: 'watchlist', label: '관심 목록' },
      { key: 'past', label: '과거 트래픽' },
      { key: 'matchfix', label: '작품 인식' },
      { key: 'schedule', label: '편성표' },
    ],
  },
  {
    group: '오늘',
    items: [
      { key: 'rising', label: '막 뜨는 작품·연관 꿀통' },
      { key: 'season', label: '시즌·오픈' },
      { key: 'golden', label: '황금키워드' },
    ],
  },
  {
    group: '드라마·영화',
    items: [
      // 한드짜 = 한국 드라마·영화 짜깁기 (한국 영화 전용 메뉴가 따로 없어서 같이 둔다)
      {
        key: 'c-kdrama',
        label: '한드짜',
        category: ['kr_drama', 'kr_movie'],
        packs: { folders: ['영드짜', '영드짜 | 커뮤형'], note: '영드짜 채널팩에서 지금 조회가 빠르게 느는 쇼츠 — 작품을 못 찾은 것까지' },
      },
      // 해외 영드짜 = 해외 드라마·영화 짜깁기 (해외 예능은 예드짜에)
      {
        key: 'c-intl',
        label: '해외 영드짜',
        category: ['intl_drama', 'intl_movie'],
        packs: { folders: ['해외 영드짜', '해외 미국드라마'], note: '해외 영드짜 채널팩(해외 채널 포함)에서 지금 조회가 빠르게 느는 쇼츠' },
      },
      // 예드짜 = 예능 짜깁기 — 지상파·OTT 예능은 TMDB 작품으로, 유튜브 예능(웹예능)은 TMDB 에 없어서 채널팩 터진 쇼츠로
      {
        key: 'c-variety',
        label: '예드짜',
        category: ['kr_variety', 'intl_variety'],
        packs: {
          folders: ['한국 예능', '해외 예능'],
          note: '예능 채널팩에서 지금 조회가 빠르게 느는 쇼츠 — 지상파 예능은 물론 TMDB 에 없는 유튜브 예능(웹예능) 클립까지',
        },
      },
      { key: 'awards', label: '시상식' },
    ],
  },
  {
    group: '인물·예능',
    items: [
      { key: 'person', label: '인물선점' },
      { key: 'fan', label: '팬튜브' },
      { key: 'speed', label: '속도전' },
      { key: 'comedy', label: '코미디' },
      { key: 'sketch', label: '스케치코미디' },
    ],
  },
  {
    // 유튜브 쇼츠 채널팩(pint 쇼핑 쇼츠·셀럽 쇼핑·여행)으로 지금 도는 화면
    group: '쇼핑·여행 (유튜브)',
    items: [
      { key: 'yt-shopping', label: '쇼핑쇼츠(유튜브)' },
      { key: 'yt-travel', label: '여행쇼츠(유튜브)' },
    ],
  },
];

/** 터진 영상 화면을 채널팩·형식·정렬만 바꿔 쓰는 메뉴 */
export const HOT_PRESETS: Record<string, HotPreset> = {
  hot: HOT_DEFAULT,
  fan: { title: '팬튜브', subtitle: '아이돌·셀럽 팬 채널에서 지금 뜨는 쇼츠', folders: ['아이돌 팬튜브', '셀럽 팬튜브'], window: 6 },
  comedy: {
    title: '코미디',
    subtitle: '웃긴 영상·커뮤·짤 채널에서 지금 뜨는 쇼츠',
    folders: ['커뮤형', '썰 | 짤형', '인스타 틱톡 짜집기', '해짜 | 웃긴영상, 밈'],
    window: 6,
  },
  sketch: {
    title: '스케치코미디',
    subtitle: '스케치 코미디 채널팩(해외 채널 포함)에서 지금 뜨는 쇼츠 — 형식·소재를 가져와 한국 상황으로 바꿀 거리',
    folders: ['스케치코미디', '스케치코미디(원본)'],
    window: 24,
  },
  'yt-shopping': {
    title: '쇼핑쇼츠(유튜브)',
    subtitle: '유튜브 쇼핑 쇼츠·셀럽 쇼핑 채널에서 지금 뜨는 쇼츠 — 뜨는 상품',
    folders: ['쇼핑 쇼츠', '셀럽 쇼핑'],
    window: 24,
  },
  'yt-travel': {
    title: '여행쇼츠(유튜브)',
    subtitle: '유튜브 여행 채널에서 지금 뜨는 쇼츠 — 뜨는 숙소·여행지',
    folders: ['여행'],
    window: 24,
  },
};

export const NAV_ITEMS = NAV.flatMap((g) => g.items);
