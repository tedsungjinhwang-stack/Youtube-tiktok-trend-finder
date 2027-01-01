/** 쿠팡 손익 계산. 화면·서버·예시가 모두 이 식 하나를 쓴다. */
import type { Agg, Product, Settings } from './types';

/** 쿠팡 판매수수료와 광고비는 VAT 별도로 표시된다 */
export const VAT = 1.1;

export const EMPTY_AGG: Agg = {
  qty: 0,
  cancelQty: 0,
  gross: 0,
  cancel: 0,
  coupon: 0,
  adSpend: 0,
  adSales: 0,
  clicks: 0,
  impressions: 0,
  fee: 0,
  logistics: 0,
  cogs: 0,
  expense: 0,
  expenseCoupon: 0,
};

export function sumAgg(rows: Agg[]): Agg {
  const out = { ...EMPTY_AGG };
  for (const r of rows) for (const k of Object.keys(out) as (keyof Agg)[]) out[k] += r[k];
  return out;
}

export type Derived = {
  /** 순판매 수량 */
  netQty: number;
  /** 취소·쿠폰 반영 매출 */
  net: number;
  /** 청구 광고비 (VAT 포함) */
  adBilled: number;
  /** 정산액 추정 = 매출 − 수수료 − 물류비 − 청구 광고비 */
  settle: number;
  /** 운영순이익 = 정산액 − 매입원가 − 기타비용. 세금 내기 전 */
  profit: number;
  /** 매출 대비 순이익 %. 매출이 없으면 null */
  margin: number | null;
  /** 광고 ROAS %. 광고비가 없으면 null */
  roas: number | null;
};

export function derive(a: Agg, s: Settings): Derived {
  const net = a.gross - a.cancel - a.coupon - a.expenseCoupon;
  const adBilled = Math.round(a.adSpend * (s.adVat ? VAT : 1));
  const settle = Math.round(net - a.fee - a.logistics - adBilled);
  const profit = Math.round(settle - a.cogs - a.expense);
  return {
    netQty: a.qty - a.cancelQty,
    net,
    adBilled,
    settle,
    profit,
    margin: net > 0 ? (profit / net) * 100 : null,
    roas: a.adSpend > 0 ? (a.adSales / a.adSpend) * 100 : null,
  };
}

/** 수수료 (VAT 포함). 쿠폰을 빼기 전 금액에 붙는다 */
export function feeOf(price: number, feeRate: number): number {
  return (price * feeRate * VAT) / 100;
}

/**
 * 손익분기 ROAS % — 이보다 낮으면 그 광고 매출은 팔수록 손해.
 * 광고비를 뺀 개당 마진이 0 이하면 광고로는 남길 수 없어 null.
 */
export function breakEvenRoas(
  price: number,
  unit: { unitCost: number; logistics: number; feeRate: number },
  adVat: boolean
): number | null {
  const margin = price - feeOf(price, unit.feeRate) - unit.logistics - unit.unitCost;
  if (price <= 0 || margin <= 0) return null;
  return ((price * (adVat ? VAT : 1)) / margin) * 100;
}

/** 재고 보충. 입고 대기 수량은 이미 들어올 것으로 보고 뺀다 */
export function restock(stock: number, inbound: number, perDay: number, days: number) {
  return {
    need: Math.max(0, Math.ceil(perDay * days - stock - inbound)),
    /** 지금 재고로 며칠 파는지. 안 팔리면 null */
    daysLeft: perDay > 0 ? stock / perDay : null,
  };
}

/** 별점 평균. stars = [5점, 4점, 3점, 2점, 1점] 개수 */
export function starAverage(stars: number[]): { count: number; avg: number | null } {
  const count = stars.reduce((n, v) => n + v, 0);
  const sum = stars.reduce((n, v, i) => n + v * (5 - i), 0);
  return { count, avg: count ? sum / count : null };
}

/** 평균을 target 까지 올리는 데 필요한 5점 개수 */
export function fivesNeeded(stars: number[], target: number): number {
  const { count, avg } = starAverage(stars);
  if (avg === null || avg >= target) return 0;
  // 소수 오차로 1개가 더 나오지 않게 살짝 뺀 뒤 올림
  return Math.ceil((target * count - avg * count) / (5 - target) - 1e-9);
}

export function productLabel(p: Pick<Product, 'productName' | 'optionName' | 'optionId'> | undefined, id = ''): string {
  if (!p) return id;
  const name = p.productName || p.optionId;
  return p.optionName && !name.includes(p.optionName) ? `${name} · ${p.optionName}` : name;
}

/* ─────────────── 날짜 (YYYY-MM-DD 문자열) ─────────────── */

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export function dateList(from: string, to: string): string[] {
  const n = daysBetween(from, to);
  return n > 0 ? Array.from({ length: n }, (_, i) => addDays(from, i)) : [];
}

export function isDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && addDays(v, 0) === v;
}
