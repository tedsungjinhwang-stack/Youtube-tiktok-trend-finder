/** 쿠팡 API 입력 검사 */
import { z } from 'zod';
import { isDate } from './calc';
import { EXPENSE_KINDS, NO_OPTION } from './types';

export const zDate = z.string().refine(isDate, '날짜 형식이 아니에요');
const INT = 2_000_000_000;
const int = z.number().finite().min(-INT).max(INT).transform((n) => Math.round(n));
const pos = z.number().finite().min(0).max(INT).transform((n) => Math.round(n));
export const zOption = z.string().regex(/^\d{5,20}$/, '옵션 ID는 숫자예요');
const name = z.string().max(500);

const zSales = z.object({
  optionId: zOption, productName: name.default(''), optionName: name.default(''),
  qty: int, cancelQty: int.default(0), gross: int, cancel: int.default(0), coupon: int.default(0),
});
const zAds = z.object({
  optionId: zOption.or(z.literal(NO_OPTION)), productName: name.default(''), optionName: name.default(''),
  adSpend: int, adSales: int, clicks: int.default(0), impressions: int.default(0),
});
const zKeyword = z.object({
  optionId: zOption, keyword: z.string().min(1).max(300), adSpend: int, adSales: int, clicks: int.default(0), impressions: int.default(0),
});
const unique = <T,>(key: (v: T) => string) => (a: T[]) => new Set(a.map(key)).size === a.length;

export const zSalesDays = z
  .array(z.object({ date: zDate, rows: z.array(zSales).max(20_000).refine(unique((r) => r.optionId), '같은 옵션이 두 번 있어요'), keywords: z.array(z.never()).max(0).default([]) }))
  .max(400);
export const zAdsDays = z
  .array(z.object({
    date: zDate,
    rows: z.array(zAds).max(20_000).refine(unique((r) => r.optionId), '같은 옵션이 두 번 있어요'),
    keywords: z.array(zKeyword).max(50_000).refine(unique((r) => `${r.optionId}\n${r.keyword}`), '같은 키워드가 두 번 있어요'),
  }))
  .max(400);
export const zItems = z
  .array(z.object({
    optionId: zOption, productName: name.optional(), optionName: name.optional(),
    stock: pos.optional(), unitCost: pos.optional(), logistics: pos.optional(), feeRate: z.number().min(0).max(60).optional(),
  }))
  .max(20_000)
  .refine(unique((r) => r.optionId), '같은 옵션이 두 번 있어요');

export const zImport = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sales'), fileName: name, days: zSalesDays }),
  z.object({ kind: z.literal('ads'), fileName: name, days: zAdsDays }),
  z.object({ kind: z.literal('items'), items: zItems }),
]);

export const zPush = z.discriminatedUnion('type', [
  z.object({ type: z.literal('data'), sales: zSalesDays, items: zItems, note: z.string().max(300).default('') }),
  z.object({ type: z.literal('error'), note: z.string().max(300) }),
  z.object({ type: z.literal('hello') }),
]);

const id = z.string().min(1).max(64);
const memo = z.string().max(300).default('');
export const zEdit = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('settings'),
    feeRate: z.number().min(0).max(60), payoutRate: z.number().int().min(0).max(100),
    targetRoas: z.number().int().min(0).max(10_000), reorderDays: z.number().int().min(1).max(365), adVat: z.boolean(),
  }),
  z.object({
    op: z.literal('product'), optionId: zOption,
    productName: name.optional(), optionName: name.optional(), unitCost: pos.optional(), logistics: pos.optional(),
    feeRate: z.number().min(0).max(60).nullable().optional(), stock: pos.nullable().optional(),
    targetRoas: z.number().int().min(0).max(10_000).nullable().optional(),
    stars: z.array(pos).refine((a) => a.length === 0 || a.length === 5).optional(), hidden: z.boolean().optional(),
  }),
  z.object({ op: z.literal('productDelete'), optionId: zOption }),
  z.object({ op: z.literal('expense'), date: zDate, kind: z.enum(EXPENSE_KINDS), optionId: zOption.nullable().default(null), amount: int.refine((n) => n !== 0, '금액을 적어 주세요'), memo }),
  z.object({ op: z.literal('expenseDelete'), id }),
  z.object({ op: z.literal('purchase'), date: zDate, optionId: zOption, qty: pos.refine((n) => n > 0, '수량을 적어 주세요'), unitCost: pos, memo, setCost: z.boolean().default(false) }),
  z.object({ op: z.literal('purchaseReceive'), id }),
  z.object({ op: z.literal('purchaseDelete'), id }),
  z.object({ op: z.literal('rank'), optionId: zOption, keyword: z.string().trim().min(1).max(100), date: zDate, rank: z.number().int().min(1).max(9999).nullable() }),
  z.object({ op: z.literal('rankDelete'), optionId: zOption, keyword: z.string().min(1).max(100) }),
  z.object({ op: z.literal('exclude'), optionId: zOption, keyword: z.string().min(1).max(300), on: z.boolean() }),
]);
export type Edit = z.input<typeof zEdit>;
