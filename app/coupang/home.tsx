'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  addDays, breakEvenRoas, dateList, derive, EMPTY_AGG, fivesNeeded, productLabel, restock, starAverage, sumAgg, type Derived,
} from '@/lib/coupang/calc';
import { demoKeywords } from '@/lib/coupang/demo';
import { type KeywordRow, NO_OPTION, type OptionRow, type Product } from '@/lib/coupang/types';
import { kstTodayDate } from '@/lib/kst';
import { Donut, type Slice, Spark, Trend, type TrendRow } from './charts';
import { Btn, call, Card, type Ctx, Empty, Field, inputClass, inputStyle, md, Modal, Money, Name, num, NumCell, parseNum, pct, ProductSelect, rowLine, Seg, short, Tag, td, th, won } from './ui';

type Row = OptionRow & Derived & { p?: Product; label: string };

export function Home({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const s = data.settings;
  const rows: Row[] = useMemo(
    () => data.options.map((o) => ({ ...o, ...derive(o, data.settings), p: ctx.product(o.optionId), label: o.optionId === NO_OPTION ? '옵션 없는 광고' : productLabel(ctx.product(o.optionId), o.optionId) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data]
  );
  const inRange = data.daily.filter((d) => d.date >= data.range.from && d.date <= data.range.to);
  const total = sumAgg(inRange);
  const t = derive(total, s);
  const daily = inRange.map((d) => derive(d, s));
  const organic = Math.max(0, total.gross - total.adSales);
  const adShare = total.gross > 0 ? Math.min(100, (total.adSales / total.gross) * 100) : 0;

  const trend: TrendRow[] = useMemo(() => {
    const from = [data.range.from, addDays(data.range.to, -29)].sort()[0];
    const start = data.firstDate && data.firstDate > from ? data.firstDate : from;
    const byDate = new Map(data.daily.map((d) => [d.date, derive(d, data.settings)]));
    const has = new Set([...data.salesDates, ...data.adDates]);
    return dateList(start, data.range.to).map((date) => {
      const d = has.has(date) ? byDate.get(date) ?? derive(EMPTY_AGG, data.settings) : undefined;
      return { date, net: d?.net ?? null, profit: d?.profit ?? null, ad: d?.adBilled ?? null };
    });
  }, [data]);

  return (
    <div className="space-y-4">
      <Notices ctx={ctx} rows={rows} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi title="매출" sub="취소·쿠폰 뺀 금액" value={won(t.net)} foot={`하루 평균 ${won(t.net / Math.max(1, daily.length))}`} spark={daily.map((d) => d.net)} color="var(--viz-1)" />
        <div className="card-surface theme-fade min-w-0 rounded-[22px] p-4">
          <KpiHead title="매출 구성" sub="쿠폰 빼기 전" />
          <div className="mt-2 flex h-3 gap-[2px] overflow-hidden rounded-[4px]" aria-hidden>
            <div style={{ width: `${adShare}%`, background: 'var(--viz-2)' }} />
            <div className="flex-1" style={{ background: 'var(--viz-1)' }} />
          </div>
          <dl className="mt-2.5 space-y-1 text-[12.5px]">
            {[['광고 매출', 'var(--viz-2)', total.adSales, adShare], ['자연 매출(추정)', 'var(--viz-1)', organic, 100 - adShare]].map(([name, color, v, share]) => (
              <div key={name as string} className="flex flex-wrap items-center gap-x-1.5">
                <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color as string }} />
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="num ml-auto font-bold">{short(v as number)}원 · {pct(total.gross > 0 ? (share as number) : null)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Kpi title="정산액(추정)" sub="수수료·물류비·광고비 뺀 금액" value={won(t.settle)} foot={`빠른정산 예상 ${won((Math.max(0, t.settle) * s.payoutRate) / 100)} (${s.payoutRate}%)`} spark={daily.map((d) => d.settle)} color="var(--viz-1)" />
        <Kpi title="운영순익" sub="원가·기타비용까지 뺀, 세금 전" value={<Money v={t.profit} unit="원" />} foot={`매출의 ${pct(t.margin)}`} spark={daily.map((d) => d.profit)} color="var(--viz-3)" />
        <Kpi title="광고 ROAS" sub="전환매출 ÷ 광고비(VAT 별도)" value={pct(t.roas, 0)} foot={`전환매출 ${won(total.adSales)}`} spark={daily.map((d) => d.roas ?? 0)} color="var(--viz-2)" />
        <Kpi title="청구 광고비" sub={s.adVat ? 'VAT 포함' : 'VAT 별도'} value={won(t.adBilled)} foot={`매출의 ${pct(t.net > 0 ? (t.adBilled / t.net) * 100 : null)}`} spark={daily.map((d) => d.adBilled)} color="var(--viz-2)" />
        <Kpi title="기타비용" sub="체험단·부자재 등" value={won(total.expense)} foot={total.expenseCoupon ? `쿠폰 ${won(total.expenseCoupon)}은 매출에서 뺌` : `${data.expenses.length}건 적음`} />
        <Kpi title="순판매" sub="취소 뺀 수량" value={`${num(t.netQty)}개`} foot={`취소 ${num(total.cancelQty)}개 · ${pct(total.qty > 0 ? (total.cancelQty / total.qty) * 100 : null)}`} spark={daily.map((d) => d.netQty)} color="var(--viz-1)" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="min-w-0 space-y-4">
          <Card title="일별 지표 추이" note={`${trend[0]?.date ?? data.range.from} ~ ${data.range.to}`}>
            <Trend rows={trend} />
          </Card>
          <ProfitTable rows={rows} />
        </div>
        <div className="min-w-0 space-y-4">
          <Share rows={rows} />
          <Ranks ctx={ctx} />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <div className="min-w-0 space-y-4">
          <Restock ctx={ctx} />
          <Stars ctx={ctx} />
        </div>
        <Keywords ctx={ctx} rows={rows} />
      </div>
    </div>
  );
}

/* ─────────────── 안내 ─────────────── */

/** 빠진 자료 때문에 숫자가 실제와 다를 때 먼저 말해 준다 */
function Notices({ ctx, rows }: { ctx: Ctx; rows: Row[] }) {
  const { data, go } = ctx;
  const days = dateList(data.range.from, data.range.to);
  const noSales = days.filter((d) => !data.salesDates.includes(d)).length;
  const noAds = days.filter((d) => data.salesDates.includes(d) && !data.adDates.includes(d)).length;
  const noCost = rows.filter((r) => r.netQty > 0 && !r.p?.unitCost).length;
  const list: [string, string, () => void][] = [];
  if (noCost) list.push([`원가를 안 적은 상품이 ${noCost}개 있어서 순익이 실제보다 크게 나와요.`, '원가 적기', () => go('products')]);
  if (noAds) list.push([`광고 보고서가 없는 날이 ${noAds}일 있어요. 그날은 광고비를 0원으로 계산했어요.`, '광고 보고서 넣기', () => go('import')]);
  if (noSales) list.push([`고른 기간에 판매 자료가 없는 날이 ${noSales}일 있어요.`, '판매 자료 넣기', () => go('import')]);
  if (!list.length) return null;
  return (
    <div className="surface-warn space-y-1.5 rounded-[16px] border px-4 py-3 text-[12.5px]">
      {list.map(([text, label, onClick]) => (
        <div key={label} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{text}</span>
          <button type="button" onClick={onClick} className="font-bold underline underline-offset-2">{label}</button>
        </div>
      ))}
    </div>
  );
}

/* ─────────────── KPI ─────────────── */

function KpiHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <div className="text-[13px] font-bold">{title}</div>
      <div className="text-[11.5px] text-muted-foreground">{sub}</div>
    </div>
  );
}

function Kpi({ title, sub, value, foot, spark, color }: { title: string; sub: string; value: React.ReactNode; foot: string; spark?: number[]; color?: string }) {
  return (
    <div className="card-surface theme-fade min-w-0 rounded-[22px] p-4">
      <KpiHead title={title} sub={sub} />
      <div className="mt-1.5 break-all text-[19px] font-extrabold leading-tight tracking-tight sm:text-[22px]">{value}</div>
      <div className="mt-1 text-[12px] text-muted-foreground">{foot}</div>
      {spark && color && <Spark values={spark} color={color} />}
    </div>
  );
}

/* ─────────────── 상품별 비중 · 순위 ─────────────── */

type Metric = 'net' | 'profit' | 'loss';
const METRIC: Record<Metric, [string, (r: Row) => number]> = {
  net: ['매출', (r) => r.net],
  profit: ['순익', (r) => r.profit],
  loss: ['손실', (r) => -r.profit],
};

function Share({ rows }: { rows: Row[] }) {
  const [metric, setMetric] = useState<Metric>('net');
  // 색은 상품을 따라간다 — 매출·순익·손실을 바꿔 눌러도 같은 상품은 같은 색
  const colors = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of ['net', 'profit', 'loss'] as const) {
      const top = rows.filter((r) => METRIC[m][1](r) > 0).sort((a, b) => METRIC[m][1](b) - METRIC[m][1](a)).slice(0, 5);
      for (const r of top) if (!map.has(r.optionId) && map.size < 7) map.set(r.optionId, `var(--viz-${map.size + 1})`);
    }
    return map;
  }, [rows]);
  const [name, valueOf] = METRIC[metric];
  const sorted = rows.map((r) => ({ key: r.optionId, name: r.label, value: valueOf(r) })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((n, r) => n + r.value, 0);
  const named = sorted.slice(0, 5).filter((r) => colors.has(r.key));
  const rest = total - named.reduce((n, r) => n + r.value, 0);
  const slices: Slice[] = named.map((r) => ({ ...r, color: colors.get(r.key)! }));
  if (rest > 0.5) slices.push({ key: 'rest', name: `나머지 ${sorted.length - named.length}개`, value: rest, color: 'var(--viz-rest)' });
  const top = sorted.slice(0, 10);

  return (
    <Card title="상품별 비중" right={<Seg label="비중 기준" value={metric} onChange={setMetric} options={[['net', '매출'], ['profit', '순익'], ['loss', '손실']]} />}>
      {total > 0 ? (
        <>
          <Donut slices={slices} total={total} label={`${name} 합계`} />
          <h3 className="mb-2 mt-5 text-[13px] font-bold">{name} 순위</h3>
          <ol className="space-y-2.5">
            {top.map((r, i) => (
              <li key={r.key} className="text-[12.5px]">
                <div className="flex items-baseline gap-2">
                  <span className="num w-4 shrink-0 text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate" title={r.name}>{r.name}</span>
                  <span className="num shrink-0 font-bold">{num(r.value)}</span>
                </div>
                <div className="ml-6 mt-1 h-1.5 rounded-full" style={{ background: 'var(--subtle)' }}>
                  <div className="h-full rounded-full" style={{ width: `${(r.value / top[0].value) * 100}%`, background: metric === 'loss' ? 'var(--red)' : 'var(--viz-1)' }} />
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <Empty>{metric === 'loss' ? '손해 본 상품이 없어요' : '이 기간에는 자료가 없어요'}</Empty>
      )}
    </Card>
  );
}

/* ─────────────── 상품별 손익 ─────────────── */

type Col = { key: string; label: string; get: (r: Row) => number | null; show: (r: Row) => React.ReactNode };
const BASE: Col[] = [
  { key: 'qty', label: '순판매', get: (r) => r.netQty, show: (r) => num(r.netQty) },
  { key: 'net', label: '매출', get: (r) => r.net, show: (r) => num(r.net) },
  { key: 'ad', label: '집행 광고비', get: (r) => r.adSpend, show: (r) => num(r.adSpend) },
  { key: 'profit', label: '운영순익', get: (r) => r.profit, show: (r) => <Money v={r.profit} /> },
  { key: 'margin', label: '마진율', get: (r) => r.margin, show: (r) => pct(r.margin) },
];
const ADS: Col[] = [
  { key: 'imp', label: '노출', get: (r) => r.impressions, show: (r) => num(r.impressions) },
  { key: 'clicks', label: '클릭', get: (r) => r.clicks, show: (r) => num(r.clicks) },
  { key: 'ctr', label: '클릭률', get: (r) => (r.impressions ? (r.clicks / r.impressions) * 100 : null), show: (r) => pct(r.impressions ? (r.clicks / r.impressions) * 100 : null, 2) },
  { key: 'cpc', label: '클릭당', get: (r) => (r.clicks ? r.adSpend / r.clicks : null), show: (r) => (r.clicks ? num(r.adSpend / r.clicks) : '-') },
  { key: 'adSales', label: '전환매출', get: (r) => r.adSales, show: (r) => num(r.adSales) },
  { key: 'roas', label: 'ROAS', get: (r) => r.roas, show: (r) => pct(r.roas, 0) },
];

function ProfitTable({ rows }: { rows: Row[] }) {
  const [q, setQ] = useState('');
  const [lossOnly, setLossOnly] = useState(false);
  const [ads, setAds] = useState(false);
  const [all, setAll] = useState(false);
  const [sort, setSort] = useState<[string, 1 | -1]>(['net', -1]);
  const cols = ads ? [...BASE, ...ADS] : BASE;
  const col = cols.find((c) => c.key === sort[0]) ?? BASE[1];
  const word = q.trim().toLowerCase();
  const hit = rows
    .filter((r) => (!lossOnly || r.profit < 0) && (!word || `${r.label} ${r.optionId}`.toLowerCase().includes(word)))
    .sort((a, b) => ((col.get(a) ?? -Infinity) - (col.get(b) ?? -Infinity)) * sort[1] || a.optionId.localeCompare(b.optionId));
  const shown = all ? hit : hit.slice(0, 10);
  return (
    <Card
      title={<>상품별 손익 <span className="num font-bold text-muted-foreground">{hit.length}/{rows.length}</span></>}
      note="집행 광고비는 VAT 별도, 순익은 VAT까지 넣어 계산해요"
      right={
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="상품명, 옵션 ID" aria-label="상품 찾기" className={inputClass} style={{ ...inputStyle, width: 150 }} />
          <Toggle on={lossOnly} set={setLossOnly}>적자만</Toggle>
          <Toggle on={ads} set={setAds}>광고 지표</Toggle>
        </>
      }
    >
      {hit.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={`${th} !px-0 !text-left`}>상품</th>
                {cols.map((c) => (
                  <th key={c.key} className={th} aria-sort={sort[0] === c.key ? (sort[1] === 1 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" className="font-bold hover:text-foreground" onClick={() => setSort([c.key, sort[0] === c.key && sort[1] === -1 ? 1 : -1])}>
                      {c.label}{sort[0] === c.key ? (sort[1] === -1 ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.optionId} className="row-hover" style={rowLine}>
                  <td className="py-2"><Name p={r.p} id={r.optionId} /></td>
                  {cols.map((c) => <td key={c.key} className={td}>{c.show(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{rows.length ? '맞는 상품이 없어요' : '이 기간에는 자료가 없어요'}</Empty>
      )}
      {hit.length > 10 && (
        <div className="mt-3 text-center">
          <Btn onClick={() => setAll(!all)}>{all ? '10개만 보기' : `전체 ${hit.length}개 보기`}</Btn>
        </div>
      )}
    </Card>
  );
}

function Toggle({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => set(!on)} className="rounded-[10px] border px-2.5 py-1.5 text-[12px] font-bold"
      style={on ? { borderColor: 'var(--accent-solid)', color: 'var(--accent-solid)' } : { borderColor: 'var(--line)' }}>
      {children}
    </button>
  );
}

/* ─────────────── 재고 보충 ─────────────── */

function Restock({ ctx }: { ctx: Ctx }) {
  const { data, go } = ctx;
  const [all, setAll] = useState(false);
  const days = data.settings.reorderDays;
  const today = kstTodayDate();
  const recent = new Map(data.recent.map((r) => [r.optionId, r]));
  const live = data.products.filter((p) => !p.hidden);
  const known = live
    .filter((p) => p.stock !== null)
    .map((p) => {
      const r = recent.get(p.optionId);
      const perDay = data.recentDays ? Math.max(0, r?.qty ?? 0) / data.recentDays : 0;
      const stock = Math.max(0, p.stock! - Math.max(0, r?.since ?? 0));
      const inbound = data.purchases.filter((x) => x.optionId === p.optionId && x.status === 'ORDERED').reduce((n, x) => n + x.qty, 0);
      const a = restock(stock, inbound, perDay, days);
      return { p, perDay, stock, inbound, left: a.daysLeft, need: a.need, need30: restock(stock, inbound, perDay, 30).need };
    })
    .sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9));
  const unknown = live.length - known.length;
  const shown = all ? known : known.slice(0, 8);
  return (
    <Card title="재고 보충" note={`최근 30일 하루 평균 판매로 계산 · 입고 대기 수량은 뺐어요${unknown ? ` · 재고를 안 적은 상품 ${unknown}개` : ''}`} right={<Btn onClick={() => go('products')}>재고 적기</Btn>}>
      {known.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={`${th} !px-0 !text-left`}>상품</th>
                <th className={th}>판매 가능</th>
                <th className={th}>현재고</th>
                <th className={th}>하루 판매</th>
                <th className={th}>입고 대기</th>
                <th className={th}>30일 추가</th>
                {days !== 30 && <th className={th}>{days}일 추가</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.p.optionId} className="row-hover" style={rowLine}>
                  <td className="py-2"><Name p={r.p} id={r.p.optionId} /></td>
                  <td className={td}>
                    {r.left === null ? <Tag tone="neutral">판매 없음</Tag> : (
                      <>
                        <Tag tone={r.left < 7 ? 'red' : r.left < 21 ? 'amber' : 'green'}>{r.stock === 0 ? '품절' : `${Math.floor(r.left)}일`}</Tag>
                        {r.stock > 0 && <div className="mt-0.5 text-[11px] text-muted-foreground">{md(addDays(today, Math.min(3000, Math.floor(r.left))))} 소진</div>}
                      </>
                    )}
                  </td>
                  <td className={td}>{num(r.stock)}</td>
                  <td className={td}>{r.perDay.toFixed(1)}</td>
                  <td className={td}>{r.inbound ? num(r.inbound) : '-'}</td>
                  <td className={td}>{r.need30 ? num(r.need30) : '-'}</td>
                  {days !== 30 && <td className={`${td} font-bold`}>{r.need ? num(r.need) : '-'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>현재고를 적으면 며칠 뒤에 떨어지는지 알려 드려요</Empty>
      )}
      {known.length > 8 && <div className="mt-3 text-center"><Btn onClick={() => setAll(!all)}>{all ? '8개만 보기' : `전체 ${known.length}개 보기`}</Btn></div>}
    </Card>
  );
}

/* ─────────────── 광고 제외 검토 ─────────────── */

const MIN_CLICKS = 5;
/** 왼쪽 두 카드(재고·별점)와 높이가 비슷해지는 줄 수 */
const FEW = 15;

function Keywords({ ctx, rows }: { ctx: Ctx; rows: Row[] }) {
  const { data, act } = ctx;
  const [span, setSpan] = useState<'1' | '7' | '15' | '30'>('7');
  const [by, setBy] = useState<'keyword' | 'product'>('keyword');
  const [hideDone, setHideDone] = useState(true);
  const [list, setList] = useState<KeywordRow[] | null>(null);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  const to = data.adDates.at(-1) ?? data.range.to;
  const from = addDays(to, 1 - Number(span));

  useEffect(() => {
    if (data.demo) return setList(demoKeywords(data).map((k) => ({ ...k, clicks: Math.ceil((k.clicks * Number(span)) / 30), adSpend: Math.round((k.adSpend * Number(span)) / 30), adSales: Math.round((k.adSales * Number(span)) / 30) })));
    let live = true;
    setList(null);
    setError('');
    call<KeywordRow[]>(`/api/coupang/keywords?from=${from}&to=${to}`).then((r) => live && setList(r), (e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [from, to, span, data]);

  /** 이 상품이 광고로 본전이 되는 ROAS. 판매가는 고른 기간의 평균 */
  const endRoas = (id: string) => {
    const r = rows.find((x) => x.optionId === id);
    if (!r?.p?.unitCost || r.netQty <= 0) return undefined;
    const price = (r.gross - r.cancel) / r.netQty;
    return breakEvenRoas(price, { unitCost: r.p.unitCost + (r.coupon + r.expenseCoupon) / r.netQty, logistics: r.p.logistics, feeRate: r.p.feeRate ?? data.settings.feeRate }, data.settings.adVat);
  };
  const grouped = by === 'keyword' ? list ?? [] : [...(list ?? []).reduce((m, k) => {
    const c = m.get(k.optionId);
    m.set(k.optionId, c ? { ...c, clicks: c.clicks + k.clicks, adSpend: c.adSpend + k.adSpend, adSales: c.adSales + k.adSales } : { ...k, keyword: '', excluded: false });
    return m;
  }, new Map<string, KeywordRow>()).values()];
  const bad = grouped
    .map((k) => ({ ...k, roas: k.adSpend > 0 ? (k.adSales / k.adSpend) * 100 : 0, target: ctx.product(k.optionId)?.targetRoas ?? data.settings.targetRoas, end: endRoas(k.optionId) }))
    .filter((k) => k.adSpend > 0 && k.clicks >= MIN_CLICKS && k.roas < k.target && !(hideDone && k.excluded))
    .sort((a, b) => b.adSpend - b.adSales * (100 / b.target) - (a.adSpend - a.adSales * (100 / a.target)));
  const shown = all ? bad : bad.slice(0, FEW);

  return (
    <Card
      title="광고 제외 검토"
      note={`${from} ~ ${to} · 클릭 ${MIN_CLICKS}번 이상인데 목표 ROAS에 못 미친 것`}
      right={
        <>
          <Seg label="기간" value={span} onChange={setSpan} options={[['1', '전날'], ['7', '7일'], ['15', '15일'], ['30', '30일']]} />
          <Seg label="묶음" value={by} onChange={setBy} options={[['keyword', '키워드'], ['product', '상품']]} />
        </>
      }
    >
      {error ? <Empty>{error}</Empty> : !list ? <Empty>불러오는 중…</Empty> : shown.length ? (
        <>
          <p className="mb-1 text-[12.5px]">
            {num(bad.length)}건에 광고비 <b className="num">{won(bad.reduce((n, k) => n + k.adSpend, 0))}</b>을 썼고 <b className="num">{won(bad.reduce((n, k) => n + k.adSales, 0))}</b>이 팔렸어요.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`${th} !px-0 !text-left`}>{by === 'keyword' ? '키워드' : '상품'}</th>
                  <th className={th}>클릭</th>
                  <th className={th}>광고비</th>
                  <th className={th}>전환매출</th>
                  <th className={th}>ROAS</th>
                  <th className={th}>본전 / 목표</th>
                  {by === 'keyword' && <th className={th}>제외했나요</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((k) => (
                  <tr key={`${k.optionId} ${k.keyword}`} className="row-hover" style={rowLine}>
                    <td className="py-2">
                      {by === 'keyword' ? <Name p={{ productName: k.keyword, optionName: productLabel(ctx.product(k.optionId), k.optionId) }} id={k.optionId} /> : <Name p={ctx.product(k.optionId)} id={k.optionId} />}
                    </td>
                    <td className={td}>{num(k.clicks)}</td>
                    <td className={td}>{num(k.adSpend)}</td>
                    <td className={td}>{num(k.adSales)}</td>
                    <td className={td}>
                      <span className="mr-1.5">{pct(k.roas, 0)}</span>
                      {k.end !== undefined && (k.end === null || k.roas < k.end) ? <Tag tone="red">손해</Tag> : <Tag tone="amber">목표 미달</Tag>}
                    </td>
                    <td className={td}>{k.end === undefined ? '원가 필요' : k.end === null ? '남는 게 없음' : pct(k.end, 0)} / {pct(k.target, 0)}</td>
                    {by === 'keyword' && (
                      <td className={td}>
                        <input
                          type="checkbox"
                          checked={k.excluded}
                          aria-label={`${k.keyword} 제외함`}
                          onChange={async (e) => {
                            const on = e.target.checked;
                            if (await act({ op: 'exclude', optionId: k.optionId, keyword: k.keyword, on })) setList((l) => l && l.map((x) => (x.optionId === k.optionId && x.keyword === k.keyword ? { ...x, excluded: on } : x)));
                          }}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <Empty>{list.length ? '목표에 못 미친 것이 없어요' : '이 기간의 광고 보고서가 없어요. 키워드가 들어 있는 보고서를 넣어 주세요'}</Empty>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted-foreground">
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> 제외한 키워드 숨기기
        </label>
        <span>체크는 표시만 해요. 실제 제외는 쿠팡 광고센터에서 해 주세요.</span>
        {bad.length > FEW && <Btn onClick={() => setAll(!all)}>{all ? `${FEW}개만 보기` : `전체 ${bad.length}개 보기`}</Btn>}
      </div>
    </Card>
  );
}

/* ─────────────── 별점 ─────────────── */

function Stars({ ctx }: { ctx: Ctx }) {
  const { data, act } = ctx;
  const [limit, setLimit] = useState<'4' | '4.5' | 'all'>('all');
  const [edit, setEdit] = useState<Product | null>(null);
  const [all, setAll] = useState(false);
  const live = data.products.filter((p) => !p.hidden);
  const recent = new Map(data.recent.map((r) => [r.optionId, r.qty7]));
  const rated = live.map((p) => ({ p, ...starAverage(p.stars) })).filter((r) => r.avg !== null && (limit === 'all' || r.avg <= Number(limit))).sort((a, b) => a.avg! - b.avg!);
  const shown = all ? rated : rated.slice(0, 8);
  return (
    <Card
      title="상품 별점"
      note="쿠팡이 별점을 내려주지 않아서 직접 적는 칸이에요"
      right={
        <>
          <Seg label="별점 범위" value={limit} onChange={setLimit} options={[['4', '4점 이하'], ['4.5', '4.5점 이하'], ['all', '전체']]} />
          <Btn onClick={() => setEdit(live[0] ?? null)} disabled={!live.length}>별점 적기</Btn>
        </>
      }
    >
      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={`${th} !px-0 !text-left`}>상품</th>
                <th className={th}>별점</th>
                <th className={th}>5 · 4 · 3 · 2 · 1점</th>
                <th className={th}>4.35점까지</th>
                <th className={th}>4.5점까지</th>
                <th className={th}>7일 판매</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.p.optionId} className="row-hover" style={rowLine}>
                  <td className="py-2"><button type="button" onClick={() => setEdit(r.p)} className="block text-left"><Name p={r.p} id={r.p.optionId} /></button></td>
                  <td className={td}><Tag tone={r.avg! <= 4 ? 'red' : r.avg! <= 4.35 ? 'amber' : 'green'}>★ {r.avg!.toFixed(2)}</Tag><div className="text-[11px] text-muted-foreground">{num(r.count)}개</div></td>
                  <td className={td}>{r.p.stars.map(num).join(' · ')}</td>
                  {[4.35, 4.5].map((goal) => <td key={goal} className={td}>{fivesNeeded(r.p.stars, goal) ? `5점 ${num(fivesNeeded(r.p.stars, goal))}개` : '넘음'}</td>)}
                  <td className={td}>{num(recent.get(r.p.optionId) ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>{live.some((p) => p.stars.length) ? '이 범위의 상품이 없어요' : 'WING 상품평 화면의 별점 개수를 적으면 목표 점수까지 5점이 몇 개 필요한지 계산해 드려요'}</Empty>
      )}
      {rated.length > 8 && <div className="mt-3 text-center"><Btn onClick={() => setAll(!all)}>{all ? '8개만 보기' : `전체 ${rated.length}개 보기`}</Btn></div>}
      {edit && <StarModal key={edit.optionId} product={edit} ctx={ctx} onPick={(id) => setEdit(ctx.product(id) ?? null)} onClose={() => setEdit(null)} onSave={async (stars) => (await act({ op: 'product', optionId: edit.optionId, stars }, '별점을 저장했어요')) && setEdit(null)} />}
    </Card>
  );
}

function StarModal({ product, ctx, onPick, onClose, onSave }: { product: Product; ctx: Ctx; onPick: (id: string) => void; onClose: () => void; onSave: (stars: number[]) => void }) {
  const [v, setV] = useState(product.stars.length === 5 ? product.stars.map(String) : ['', '', '', '', '']);
  const nums = v.map((x) => parseNum(x) ?? 0);
  const ok = nums.every((n) => Number.isFinite(n) && n >= 0);
  const { avg } = starAverage(ok ? nums : []);
  return (
    <Modal title="별점 적기" onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(avg === null ? [] : nums.map(Math.round)); }}>
        <Field label="상품">{(id) => <ProductSelect id={id} data={ctx.data} value={product.optionId} onChange={(x) => x && onPick(x)} none="상품 고르기" />}</Field>
        <div className="grid grid-cols-5 gap-2">
          {v.map((x, i) => (
            <Field key={i} label={`${5 - i}점`}>
              {(id) => <input id={id} value={x} onChange={(e) => setV(v.map((y, j) => (j === i ? e.target.value : y)))} inputMode="numeric" placeholder="0" className={`${inputClass} num text-right`} style={inputStyle} />}
            </Field>
          ))}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[13px]">{ok ? (avg === null ? '비우고 저장하면 지워져요' : `평균 ${avg.toFixed(2)}점`) : '숫자만 적어 주세요'}</span>
          <Btn type="submit" tone="main" disabled={!ok}>저장</Btn>
        </div>
      </form>
    </Modal>
  );
}

/* ─────────────── 쿠팡 순위 ─────────────── */

function Ranks({ ctx }: { ctx: Ctx }) {
  const { data, act } = ctx;
  const [optionId, setOptionId] = useState('');
  const [keyword, setKeyword] = useState('');
  const today = kstTodayDate();
  const groups = new Map<string, typeof data.ranks>();
  for (const r of data.ranks) groups.set(`${r.optionId}\n${r.keyword}`, [...(groups.get(`${r.optionId}\n${r.keyword}`) ?? []), r]);
  const save = (id: string, k: string, rank: number | null) => act({ op: 'rank', optionId: id, keyword: k, date: today, rank }, '오늘 순위를 저장했어요');
  return (
    <Card title="쿠팡 순위" note="검색 결과에서 본 순위를 적어 두면 변화를 보여 줘요. 비우면 순위 밖">
      {groups.size ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={`${th} !px-0 !text-left`}>키워드</th>
                <th className={th}>마지막</th>
                <th className={th}>변화</th>
                <th className={th}>오늘</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {[...groups].map(([key, list]) => {
                const last = list[list.length - 1];
                const prev = list[list.length - 2];
                const diff = prev && prev.rank !== null && last.rank !== null ? prev.rank - last.rank : null;
                return (
                  <tr key={key} className="row-hover" style={rowLine}>
                    <td className="py-2">
                      <a href={`https://www.coupang.com/np/search?q=${encodeURIComponent(last.keyword)}`} target="_blank" rel="noreferrer" title="쿠팡에서 검색해 보기">
                        <Name narrow p={{ productName: last.keyword, optionName: productLabel(ctx.product(last.optionId), last.optionId) }} id={last.optionId} />
                      </a>
                    </td>
                    <td className={td}>{last.rank === null ? (list.length === 1 ? '아직 없음' : '순위 밖') : `${last.rank}위`}<div className="text-[11px] text-muted-foreground">{md(last.date)}</div></td>
                    <td className={td}>{diff === null ? '-' : diff === 0 ? '그대로' : diff > 0 ? <Tag tone="green">▲ {diff}</Tag> : <Tag tone="red">▼ {-diff}</Tag>}</td>
                    <td className={`${td} text-right`}>
                      <NumCell value={last.date === today ? last.rank : null} allowNull empty="적기" width={54} label={`${last.keyword} 오늘 순위`} onSave={(v) => save(last.optionId, last.keyword, v)} />
                    </td>
                    <td className={`${td} !px-0`}><Btn tone="danger" className="!px-2" aria-label={`${last.keyword} 순위 지우기`} onClick={() => window.confirm(`'${last.keyword}' 순위 기록을 모두 지울까요?`) && act({ op: 'rankDelete', optionId: last.optionId, keyword: last.keyword }, '지웠어요')}>×</Btn></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>지켜볼 키워드를 아래에서 추가해 주세요</Empty>
      )}
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (optionId && keyword.trim() && (await save(optionId, keyword.trim(), null))) setKeyword('');
        }}
      >
        <div className="min-w-[160px] flex-1"><ProductSelect data={data} value={optionId} onChange={setOptionId} none="상품 고르기" /></div>
        <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="검색 키워드" aria-label="검색 키워드" className={`${inputClass} min-w-[120px] flex-1`} style={inputStyle} />
        <Btn type="submit" tone="main" disabled={!optionId || !keyword.trim()}>추가</Btn>
      </form>
    </Card>
  );
}

