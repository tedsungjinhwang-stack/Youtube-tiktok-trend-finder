/** 쿠팡 탭 공용 타입 — 서버 응답과 예시 데이터가 같은 모양을 쓴다 */

export type Settings = {
  /** 판매수수료 %(VAT 별도) */
  feeRate: number;
  /** 빠른정산 지급 비율 % */
  payoutRate: number;
  targetRoas: number;
  reorderDays: number;
  /** 광고비에 VAT 10% 를 더해 청구액으로 볼지 */
  adVat: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  feeRate: 10.8,
  payoutRate: 90,
  targetRoas: 330,
  reorderDays: 45,
  adVat: true,
};

/** 합계 한 덩어리 (하루 또는 옵션). fee·logistics·cogs 는 상품 원가표로 계산된 값 */
export type Agg = {
  qty: number;
  cancelQty: number;
  gross: number;
  cancel: number;
  coupon: number;
  adSpend: number;
  adSales: number;
  clicks: number;
  impressions: number;
  fee: number;
  logistics: number;
  cogs: number;
  /** 쿠폰을 뺀 기타비용 */
  expense: number;
  /** 직접 적은 쿠폰 비용 (매출에서 뺀다) */
  expenseCoupon: number;
};

export type DailyRow = Agg & { date: string };
export type OptionRow = Agg & { optionId: string };
export type MonthRow = Agg & { month: string };

export type Product = {
  optionId: string;
  productName: string;
  optionName: string;
  unitCost: number;
  logistics: number;
  feeRate: number | null;
  stock: number | null;
  stockAt: string | null;
  targetRoas: number | null;
  stars: number[];
  hidden: boolean;
};

export type Expense = {
  id: string;
  date: string;
  kind: string;
  optionId: string | null;
  amount: number;
  memo: string;
};

export type Purchase = {
  id: string;
  date: string;
  optionId: string;
  qty: number;
  unitCost: number;
  status: 'ORDERED' | 'RECEIVED';
  memo: string;
};

export type RankRow = { date: string; optionId: string; keyword: string; rank: number | null };

export type Summary = {
  demo?: boolean;
  settings: Settings;
  range: { from: string; to: string };
  /** 자료가 들어 있는 첫날·마지막 날. 없으면 null */
  firstDate: string | null;
  lastDate: string | null;
  /** 추이에 그리는 날(최소 30일) 가운데 판매·광고 자료가 들어온 날짜 */
  salesDates: string[];
  adDates: string[];
  /** range 보다 길 수 있다 — 하루만 골라도 추이는 30일을 그린다 */
  daily: DailyRow[];
  options: OptionRow[];
  months: MonthRow[];
  products: Product[];
  /** 최근 30일·7일 순판매, since = 재고를 적은 다음 날부터 팔린 수량 */
  recent: { optionId: string; qty: number; qty7: number; since: number }[];
  /** 최근 30일 가운데 판매 자료가 있는 날 수 */
  recentDays: number;
  expenses: Expense[];
  purchases: Purchase[];
  ranks: RankRow[];
  /** PC 수집 상태. 프로그램을 받은 적이 없으면 null */
  pc: { at: string | null; ok: boolean | null; note: string } | null;
};

export type KeywordRow = {
  optionId: string;
  keyword: string;
  clicks: number;
  impressions: number;
  adSpend: number;
  adSales: number;
  excluded: boolean;
};

export const EXPENSE_KINDS = ['체험단', '쿠폰', '부자재', '기타'] as const;

/** 옵션 ID 가 없는 광고(브랜드 광고 등)를 모아 두는 자리 */
export const NO_OPTION = '-';
