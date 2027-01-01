/**
 * 쿠팡에서 받은 파일의 칸 이름을 알아보고 날짜별로 모은다.
 * 칸 이름은 쿠팡이 바꿀 수 있어서, 못 알아보면 화면에서 직접 맞출 수 있게 후보만 정해 둔다.
 */
import { addDays, dateList, isDate } from './calc';
import type { Cell, Sheet } from './sheet';
import { NO_OPTION } from './types';

export type ReportKind = 'sales' | 'ads' | 'stock' | 'cost';

export const KIND_LABEL: Record<ReportKind, string> = {
  sales: '판매 실적',
  ads: '광고 보고서',
  stock: '재고',
  cost: '원가표',
};

export type FieldKey =
  | 'date' | 'optionId' | 'productName' | 'optionName'
  | 'gross' | 'cancel' | 'qty' | 'cancelQty' | 'coupon'
  | 'keyword' | 'impressions' | 'clicks' | 'adSpend' | 'adSales'
  | 'stock' | 'unitCost' | 'logistics' | 'feeRate';

type Field = { key: FieldKey; label: string; required?: boolean; names: string[] };

const DATE: Field = { key: 'date', label: '날짜', names: ['날짜', '일자', '판매일', '매출일', '주문일', '기간'] };
const OPTION: Field = {
  key: 'optionId',
  label: '옵션 ID',
  required: true,
  names: ['광고집행옵션ID', '옵션ID', '노출옵션ID', 'vendorItemId', '업체상품옵션ID'],
};
const PRODUCT: Field = { key: 'productName', label: '상품명', names: ['광고집행상품명', '상품명', '등록상품명', '노출상품명'] };
const OPTION_NAME: Field = { key: 'optionName', label: '옵션명', names: ['옵션명', '등록옵션명'] };

export const FIELDS: Record<ReportKind, Field[]> = {
  sales: [
    DATE,
    OPTION,
    PRODUCT,
    OPTION_NAME,
    { key: 'gross', label: '매출', required: true, names: ['총매출(원)', '총매출', '매출(원)', '매출', '매출액', '판매액', '판매금액'] },
    { key: 'cancel', label: '취소 금액', names: ['총취소금액', '총취소금액(원)', '취소금액', '환불금액'] },
    { key: 'qty', label: '판매 수량', required: true, names: ['총판매수', '판매량', '판매수', '판매수량', '수량'] },
    { key: 'cancelQty', label: '취소 수량', names: ['총취소된상품수', '취소된상품수', '취소수량', '환불수량'] },
    { key: 'coupon', label: '쿠폰 할인', names: ['판매자할인쿠폰', '할인쿠폰', '쿠폰할인', '즉시할인쿠폰'] },
  ],
  ads: [
    DATE,
    OPTION,
    PRODUCT,
    { key: 'keyword', label: '키워드', names: ['키워드', '검색어'] },
    { key: 'impressions', label: '노출수', names: ['노출수', '노출'] },
    { key: 'clicks', label: '클릭수', names: ['클릭수', '클릭'] },
    { key: 'adSpend', label: '광고비', required: true, names: ['광고비', '광고비(원)', '집행광고비', '집행광고비(원)'] },
    {
      key: 'adSales',
      label: '전환 매출',
      required: true,
      names: ['총전환매출액(14일)', '총전환매출액(14일)(원)', '총전환매출액', '광고전환매출', '광고전환매출(원)', '전환매출액', '총전환매출액(1일)'],
    },
  ],
  stock: [
    OPTION,
    PRODUCT,
    OPTION_NAME,
    { key: 'stock', label: '재고 수량', required: true, names: ['판매가능재고', '주문가능수량', '주문가능수량(실시간)', '판매가능수량', '재고수량', '현재고', '재고'] },
  ],
  cost: [
    OPTION,
    PRODUCT,
    OPTION_NAME,
    { key: 'unitCost', label: '매입원가', names: ['매입원가', '원가', '매입가', '사입가', '공급가'] },
    { key: 'logistics', label: '개당 물류비', names: ['개당물류비', '물류비', '배송비', '입출고배송비'] },
    { key: 'feeRate', label: '수수료율 %', names: ['수수료율', '수수료율(%)', '수수료율%', '판매수수료', '판매수수료율'] },
  ],
};

export type Mapping = Partial<Record<FieldKey, number>>;
export type Detected = { kind: ReportKind; headerRow: number; headers: string[]; mapping: Mapping };

const norm = (v: Cell | undefined) => String(v ?? '').replace(/\s+/g, '').toLowerCase();

export function mapHeaders(kind: ReportKind, headers: string[]): Mapping {
  const h = headers.map(norm);
  const out: Mapping = {};
  for (const f of FIELDS[kind]) {
    for (const n of f.names) {
      const at = h.indexOf(norm(n));
      if (at >= 0) {
        out[f.key] = at;
        break;
      }
    }
  }
  // '매출(원)'·'판매량' 은 이미 취소를 뺀 숫자다. 취소 칸을 또 빼면 두 번 빠진다.
  if (out.gross !== undefined && h[out.gross] === '매출(원)') delete out.cancel;
  if (out.qty !== undefined && h[out.qty] === '판매량') delete out.cancelQty;
  return out;
}

export function missingFields(kind: ReportKind, m: Mapping): string[] {
  return FIELDS[kind].filter((f) => f.required && m[f.key] === undefined).map((f) => f.label);
}

/** 맨 위 15줄 안에서 칸 이름이 가장 많이 맞는 줄과 종류를 고른다 */
export function detect(sheet: Sheet, only?: ReportKind): Detected | null {
  let best: (Detected & { score: number }) | null = null;
  for (let r = 0; r < Math.min(15, sheet.length); r++) {
    const headers = (sheet[r] ?? []).map((c) => String(c ?? '').trim());
    for (const kind of only ? [only] : (Object.keys(FIELDS) as ReportKind[])) {
      const mapping = mapHeaders(kind, headers);
      const miss = missingFields(kind, mapping).length;
      const own = FIELDS[kind].filter((f) => f !== OPTION && f !== PRODUCT && f !== OPTION_NAME && f !== DATE && mapping[f.key] !== undefined).length;
      if (own === 0) continue;
      const score = Object.keys(mapping).length + own - miss * 5;
      if (!best || score > best.score) best = { kind, headerRow: r, headers, mapping, score };
    }
  }
  if (!best && only) {
    const headerRow = sheet.findIndex((r) => r.filter((c) => c !== '').length >= 2);
    if (headerRow < 0) return null;
    const headers = sheet[headerRow].map((c) => String(c ?? '').trim());
    return { kind: only, headerRow, headers, mapping: mapHeaders(only, headers) };
  }
  return best && { kind: best.kind, headerRow: best.headerRow, headers: best.headers, mapping: best.mapping };
}

export function toNumber(v: Cell | undefined): number {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/[,\s원%]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** 20261227 · 2026-12-27 · 2026.12.27 · 엑셀 날짜 숫자 → YYYY-MM-DD */
export function toDate(v: Cell | undefined): string | null {
  const s = String(v ?? '').trim();
  const m = s.match(/^(20\d{2})[-./]?\s?(\d{1,2})[-./]?\s?(\d{1,2})(?:\D|$)/);
  if (m) {
    const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    return isDate(d) ? d : null;
  }
  const n = Number(s);
  if (Number.isFinite(n) && n > 40000 && n < 70000) return addDays('1899-12-30', Math.floor(n));
  return null;
}

/** 파일 이름에 든 날짜. "…20261201~20261227…" → 기간 */
export function datesInName(name: string): { from: string; to: string } | null {
  const found = (name.match(/20\d{2}[-._]?\d{2}[-._]?\d{2}/g) ?? [])
    .map((s) => toDate(s.replace(/[-._]/g, '')))
    .filter((d): d is string => !!d)
    .sort();
  return found.length ? { from: found[0], to: found[found.length - 1] } : null;
}

export type SalesRow = { optionId: string; productName: string; optionName: string; qty: number; cancelQty: number; gross: number; cancel: number; coupon: number };
export type AdsRow = { optionId: string; productName: string; optionName: string; adSpend: number; adSales: number; clicks: number; impressions: number };
export type KeywordIn = { optionId: string; keyword: string; adSpend: number; adSales: number; clicks: number; impressions: number };
export type ItemRow = { optionId: string; productName?: string; optionName?: string; stock?: number; unitCost?: number; logistics?: number; feeRate?: number };

export type Day = { date: string; rows: (SalesRow | AdsRow)[]; keywords: KeywordIn[] };

/** 기간 합계 v 를 n 일로 나눈다. 더하면 정확히 v 가 되게 나머지는 앞날부터 1씩 */
export function splitEven(v: number, n: number): number[] {
  const r = Math.round(v);
  const base = Math.trunc(r / n);
  const rest = Math.abs(r - base * n);
  return Array.from({ length: n }, (_, i) => base + (i < rest ? Math.sign(r) : 0));
}

const SUM_KEYS = ['qty', 'cancelQty', 'gross', 'cancel', 'coupon', 'adSpend', 'adSales', 'clicks', 'impressions'] as const;

type Source = { sheet: Sheet; headerRow: number; mapping: Mapping; /** 날짜 칸이 없을 때 쓰는 기간 */ period: { from: string; to: string } | null };
export type Collected = { days: Day[]; skipped: number; noDate: number };

/** 판매·광고 파일들 → 날짜별 묶음. 같은 날·같은 옵션은 더한다 */
export function collect(kind: 'sales' | 'ads', sources: Source[]): Collected {
  const days = new Map<string, { rows: Map<string, Record<string, number | string>>; keywords: Map<string, Record<string, number | string>> }>();
  let skipped = 0;
  let noDate = 0;
  const fields = FIELDS[kind].map((f) => f.key);

  for (const { sheet, headerRow, mapping, period } of sources) {
    const at = (row: Cell[], k: FieldKey) => (mapping[k] === undefined ? undefined : row[mapping[k]!]);
    for (const row of sheet.slice(headerRow + 1)) {
      if (!row.some((c) => c !== '' && c !== undefined)) continue;
      const rawId = String(at(row, 'optionId') ?? '').trim();
      const hasId = /^\d{5,}$/.test(rawId);
      // 합계 줄처럼 옵션 ID 가 없는 줄은 뺀다. 광고는 옵션 없는 광고비도 실제로 나간 돈이라 따로 모은다
      if (!hasId && !(kind === 'ads' && (rawId === '' || rawId === '-') && toDateOrPeriod(at(row, 'date'), period) && toNumber(at(row, 'adSpend')) > 0 && !/합계|총계|total/i.test(row.join(' ')))) {
        skipped++;
        continue;
      }
      const id = hasId ? rawId : NO_OPTION;
      const own = mapping.date === undefined ? null : toDate(at(row, 'date'));
      const dates = own ? [own] : mapping.date === undefined && period ? dateList(period.from, period.to) : [];
      if (dates.length === 0) {
        noDate++;
        continue;
      }
      const parts = Object.fromEntries(
        SUM_KEYS.filter((k) => fields.includes(k)).map((k) => [k, splitEven(toNumber(at(row, k)), dates.length)])
      );
      const keyword = String(at(row, 'keyword') ?? '').trim();
      dates.forEach((date, i) => {
        if (!days.has(date)) days.set(date, { rows: new Map(), keywords: new Map() });
        const day = days.get(date)!;
        const add = (map: Map<string, Record<string, number | string>>, key: string, seed: Record<string, number | string>) => {
          const cur = map.get(key) ?? { ...seed, ...Object.fromEntries(Object.keys(parts).map((k) => [k, 0])) };
          for (const k of Object.keys(parts)) cur[k] = (cur[k] as number) + parts[k][i];
          map.set(key, cur);
        };
        add(day.rows, id, {
          optionId: id,
          productName: hasId ? String(at(row, 'productName') ?? '').trim() : '옵션 없는 광고',
          optionName: String(at(row, 'optionName') ?? '').trim(),
        });
        if (kind === 'ads' && hasId && keyword && keyword !== '-' && (parts.clicks?.[i] || parts.adSpend?.[i] || parts.adSales?.[i])) {
          add(day.keywords, `${id}\n${keyword}`, { optionId: id, keyword });
        }
      });
    }
  }
  return {
    days: [...days.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, d]) => ({ date, rows: [...d.rows.values()] as unknown as Day['rows'], keywords: [...d.keywords.values()] as unknown as KeywordIn[] })),
    skipped,
    noDate,
  };
}

function toDateOrPeriod(v: Cell | undefined, period: Source['period']): boolean {
  return !!toDate(v) || (v === undefined && !!period);
}

/** 재고·원가표 → 옵션별 한 줄. 비어 있는 칸은 건드리지 않게 아예 뺀다 */
export function collectItems(kind: 'stock' | 'cost', sheet: Sheet, headerRow: number, mapping: Mapping): ItemRow[] {
  const out = new Map<string, ItemRow>();
  for (const row of sheet.slice(headerRow + 1)) {
    const at = (k: FieldKey) => (mapping[k] === undefined ? '' : row[mapping[k]!] ?? '');
    const optionId = String(at('optionId')).trim();
    if (!/^\d{5,}$/.test(optionId)) continue;
    const item: ItemRow = { optionId, productName: String(at('productName')).trim(), optionName: String(at('optionName')).trim() };
    const keys = kind === 'stock' ? (['stock'] as const) : (['unitCost', 'logistics', 'feeRate'] as const);
    for (const k of keys) {
      const v = at(k);
      if (String(v).trim() !== '') item[k] = k === 'feeRate' ? toNumber(v) : Math.round(toNumber(v));
    }
    // 재고가 창고별로 나뉘어 있으면 더한다
    const prev = out.get(optionId);
    if (kind === 'stock' && prev?.stock !== undefined && item.stock !== undefined) item.stock += prev.stock;
    out.set(optionId, item);
  }
  return [...out.values()];
}
