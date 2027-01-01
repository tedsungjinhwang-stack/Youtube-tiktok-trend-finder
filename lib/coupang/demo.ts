/** 자료를 넣기 전에 완성된 모습을 보여 주는 예시. 전부 지어낸 숫자이고 어디에도 저장되지 않는다. */
import { addDays, dateList, EMPTY_AGG, feeOf, sumAgg } from './calc';
import { DEFAULT_SETTINGS, type Agg, type DailyRow, type KeywordRow, type MonthRow, type OptionRow, type Summary } from './types';

/** 늘 같은 예시가 나오게 하는 간단한 난수 */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// 이름, 옵션, 판매가, 원가, 물류비, 하루 판매, 광고 비중, 광고 ROAS, 재고, 별점
const ITEMS: [string, string, number, number, number, number, number, number, number | null, number[]][] = [
  ['예시) 접이식 빨래바구니', '그레이 1개', 15900, 4200, 2900, 21, 0.72, 4.1, 980, [412, 61, 18, 7, 9]],
  ['예시) 실리콘 조리도구', '5종 세트', 19800, 6100, 3100, 14, 0.81, 3.6, 250, [268, 70, 31, 14, 22]],
  ['예시) 차량용 수납걸이', '블랙 2개', 11900, 2600, 2700, 19, 0.58, 4.8, 1430, [530, 44, 9, 3, 4]],
  ['예시) 욕실 미끄럼방지매트', '40x60', 13500, 3900, 2900, 11, 0.9, 2.3, 120, [95, 38, 27, 16, 24]],
  ['예시) 캠핑 랜턴', '충전식', 27900, 11200, 3300, 6, 0.77, 3.1, 64, [143, 29, 12, 6, 11]],
  ['예시) 강아지 배변패드', '100매', 16900, 8800, 3600, 13, 0.69, 3.9, 410, [377, 52, 15, 8, 10]],
  ['예시) 냉장고 정리함', '3개 세트', 14900, 4700, 3000, 9, 0.84, 1.9, 720, [61, 22, 14, 9, 13]],
  ['예시) 목베개', '메모리폼', 21900, 7300, 3200, 5, 0.62, 3.4, null, []],
  ['예시) 전선 정리클립', '20개', 7900, 1100, 2500, 16, 0.55, 3.2, 2100, [214, 31, 10, 4, 6]],
  ['예시) 아이 물놀이 튜브', '90cm', 18900, 6900, 3200, 3, 0.95, 1.4, 35, [18, 9, 8, 6, 12]],
];
const KEYS = ['대용량', '추천', '가성비', '선물', '세트', '국산', '미니', '무료배송', '튼튼한', '인기'];
const idOf = (i: number) => String(70000000001 + i * 137);

export function demoSummary(today: string, from?: string, to?: string): Summary {
  const rnd = seeded(20260101);
  const last = addDays(today, -1);
  const first = addDays(last, -89);
  const end = to && to < last ? to : last;
  const start = from && from > first ? from : from ? first : addDays(end, -29);
  const byDay = new Map<string, Agg[]>();
  const cells: (Agg & { date: string; optionId: string })[] = [];
  dateList(first, last).forEach((date, d) => {
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    const wave = (dow === 0 || dow === 1 ? 1.22 : dow === 5 ? 0.84 : 1) * (0.82 + d / 300);
    ITEMS.forEach(([, , price, cost, ship, perDay, adShare, roas], i) => {
      const qty = Math.round(perDay * wave * (0.6 + rnd() * 0.8));
      const cancelQty = rnd() < 0.3 ? Math.min(qty, 1) : 0;
      const gross = qty * price;
      const adSales = Math.round((gross * adShare * (0.85 + rnd() * 0.25)) / 100) * 100;
      const cell: Agg = {
        ...EMPTY_AGG, qty, cancelQty, gross, cancel: cancelQty * price, coupon: i % 3 === 0 ? qty * 500 : 0, adSales,
        adSpend: Math.round(adSales / (roas * (0.8 + rnd() * 0.45))), clicks: Math.round(adSales / price / 0.11), impressions: Math.round(adSales / price / 0.0011),
        fee: feeOf(gross - cancelQty * price, DEFAULT_SETTINGS.feeRate), logistics: (qty - cancelQty) * ship, cogs: (qty - cancelQty) * cost,
      };
      cells.push({ ...cell, date, optionId: idOf(i) });
      byDay.set(date, [...(byDay.get(date) ?? []), cell]);
    });
  });
  const expenses = [3, 9, 16, 24, 41, 63].map((ago, i) => ({
    id: `demo${i}`, date: addDays(last, -ago), kind: i % 3 === 2 ? '부자재' : '체험단', optionId: i % 3 === 2 ? null : idOf(i), amount: 180000 + i * 45000, memo: i % 3 === 2 ? '박스·완충재' : '체험단 10명',
  }));
  const within = (d: string, a: string, b: string) => d >= a && d <= b;
  const trendFrom = [start, addDays(end, -29)].sort()[0];
  const costOn = (test: (e: (typeof expenses)[number]) => boolean) => expenses.filter(test).reduce((n, e) => n + e.amount, 0);
  const daily: DailyRow[] = [...byDay].filter(([d]) => within(d, trendFrom, end)).map(([date, rows]) => ({ ...sumAgg(rows), date, expense: costOn((e) => e.date === date) }));
  const options: OptionRow[] = ITEMS.map((_, i) => ({
    ...sumAgg(cells.filter((c) => c.optionId === idOf(i) && within(c.date, start, end))), optionId: idOf(i),
    expense: costOn((e) => e.optionId === idOf(i) && within(e.date, start, end)),
  }));
  const months: MonthRow[] = [...new Set(cells.map((c) => c.date.slice(0, 7)))].sort().reverse().map((month) => ({
    ...sumAgg(cells.filter((c) => c.date.startsWith(month))), month, expense: costOn((e) => e.date.startsWith(month)),
  }));
  const net = (i: number, days: number) => cells.filter((c) => c.optionId === idOf(i) && c.date > addDays(last, -days)).reduce((n, c) => n + c.qty - c.cancelQty, 0);
  return {
    demo: true,
    settings: DEFAULT_SETTINGS,
    range: { from: start, to: end },
    firstDate: first,
    lastDate: last,
    salesDates: daily.map((d) => d.date),
    adDates: daily.map((d) => d.date),
    daily,
    options,
    months,
    products: ITEMS.map(([productName, optionName, , unitCost, logistics, , , , stock, stars], i) => ({
      optionId: idOf(i), productName, optionName, unitCost, logistics, feeRate: null, stock, stockAt: null, targetRoas: null, stars, hidden: false,
    })),
    recent: ITEMS.map((_, i) => ({ optionId: idOf(i), qty: net(i, 30), qty7: net(i, 7), since: 0 })),
    recentDays: 30,
    expenses: expenses.filter((e) => within(e.date, start, end)),
    purchases: [
      { id: 'p1', date: addDays(last, -6), optionId: idOf(1), qty: 300, unitCost: 6100, status: 'ORDERED', memo: '2차' },
      { id: 'p2', date: addDays(last, -12), optionId: idOf(3), qty: 200, unitCost: 3900, status: 'ORDERED', memo: '' },
      { id: 'p3', date: addDays(last, -35), optionId: idOf(0), qty: 1000, unitCost: 4200, status: 'RECEIVED', memo: '3차' },
    ],
    ranks: [0, 2, 5].flatMap((i) => [14, 7, 1].map((ago, n) => ({ date: addDays(last, -ago), optionId: idOf(i), keyword: ['빨래바구니', '차량용 걸이', '배변패드'][[0, 2, 5].indexOf(i)], rank: 24 - n * 5 + i }))),
    pc: null,
  };
}

export function demoKeywords(s: Summary): KeywordRow[] {
  const rnd = seeded(77);
  return s.products.flatMap((p) => {
    const o = s.options.find((x) => x.optionId === p.optionId);
    if (!o) return [];
    const base = p.productName.replace('예시) ', '');
    return KEYS.slice(0, 6).map((k, i) => {
      const adSpend = Math.round((o.adSpend * (0.3 - i * 0.045) * (0.7 + rnd() * 0.5)) / 10) * 10;
      const adSales = i >= 4 && rnd() < 0.5 ? 0 : Math.round(adSpend * (4.6 - i * 0.75) * (0.6 + rnd() * 0.7));
      return { optionId: p.optionId, keyword: i === 0 ? base : `${k} ${base.split(' ').pop()}`, clicks: Math.max(3, Math.round(adSpend / 420)), impressions: Math.round(adSpend / 3), adSpend, adSales, excluded: false };
    });
  });
}
