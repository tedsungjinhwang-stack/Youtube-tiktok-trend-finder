'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast, Toaster } from 'sonner';
import { addDays, daysBetween } from '@/lib/coupang/calc';
import { demoSummary } from '@/lib/coupang/demo';
import type { Summary } from '@/lib/coupang/types';
import { kstTodayDate } from '@/lib/kst';
import { Home } from './home';
import { ImportTab } from './import';
import { Calculator, Costs, Months, Products, Purchases } from './manage';
import { Btn, call, Card, type Ctx, inputClass, inputStyle, type TabKey } from './ui';

const TABS: [TabKey, string][] = [
  ['home', '홈'],
  ['months', '월별 정산'],
  ['products', '상품·원가'],
  ['purchases', '구매 장부'],
  ['calc', '마진 계산기'],
  ['costs', '비용'],
  ['import', '자료 넣기'],
];
/** 기간을 고르는 줄이 의미 있는 화면 */
const RANGED: TabKey[] = ['home', 'costs', 'calc'];

type Range = { from: string; to: string };

export function CoupangClient() {
  const [tab, setTab] = useState<TabKey>('home');
  const [range, setRange] = useState<Range | null>(null);
  const [demo, setDemo] = useState(false);
  const [real, setReal] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    setBusy(true);
    try {
      const d = await call<Summary>(`/api/coupang/summary${range ? `?from=${range.from}&to=${range.to}` : ''}`);
      if (mine !== turn.current) return; // 기간을 빨리 바꾸면 늦게 온 옛 답은 버린다
      setReal(d);
      setError('');
    } catch (e) {
      if (mine === turn.current) setError(e instanceof Error ? e.message : '불러오지 못했어요');
    }
    if (mine === turn.current) setBusy(false);
  }, [range]);
  useEffect(() => void load(), [load]);

  const data = useMemo(() => (demo ? demoSummary(kstTodayDate(), range?.from, range?.to) : real), [demo, range, real]);
  const byId = useMemo(() => new Map(data?.products.map((p) => [p.optionId, p])), [data]);

  const ctx: Ctx | null = data && {
    data,
    product: (id) => byId.get(id),
    go: setTab,
    reload: load,
    act: async (edit, done) => {
      if (data.demo) {
        toast.info('예시라서 저장되지 않아요');
        return false;
      }
      try {
        await call('/api/coupang/edit', edit);
        if (done) toast.success(done);
        await load();
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : '저장하지 못했어요');
        return false;
      }
    },
  };

  const empty = data && !data.demo && !data.lastDate;
  const switchDemo = (on: boolean) => {
    setRange(null);
    setDemo(on);
  };

  return (
    <div className="space-y-4 p-4 pb-16 xl:p-0 xl:pb-16">
      {/* 알림 색도 테마 변수를 따라간다 */}
      <Toaster position="bottom-center" toastOptions={{ style: { background: 'var(--panel)', color: 'hsl(var(--foreground))', borderColor: 'var(--border-dashed)' } }} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="쿠팡 메뉴" className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1">
          {TABS.map(([k, name]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}
              className={`shrink-0 rounded-[10px] px-3 py-2 text-[13.5px] font-bold ${tab === k ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              style={tab === k ? { background: 'var(--chip)' } : undefined}>
              {name}
            </button>
          ))}
        </nav>
        {data && RANGED.includes(tab) && !empty && <RangePicker data={data} onPick={setRange} busy={busy} />}
      </div>

      {demo && (
        <div className="surface-warn flex flex-wrap items-center justify-between gap-2 rounded-[16px] border px-4 py-3 text-[13px]">
          <span><b>예시를 보고 있어요.</b> 상품과 숫자는 모두 지어낸 것이고 저장되지 않아요.</span>
          <Btn onClick={() => switchDemo(false)}>내 자료 보기</Btn>
        </div>
      )}
      {error && !demo && (
        <div className="surface-warn flex flex-wrap items-center justify-between gap-2 rounded-[16px] border px-4 py-3 text-[13px]">
          <span>{error}</span>
          <Btn onClick={() => void load()}>다시 불러오기</Btn>
        </div>
      )}

      {!ctx ? (
        !error && <Card><p className="py-16 text-center text-[13px] text-muted-foreground">불러오는 중…</p></Card>
      ) : tab === 'home' ? (
        empty ? (
          <Card>
            <div className="mx-auto max-w-[460px] py-12 text-center">
              <h1 className="text-[18px] font-extrabold">아직 쿠팡 자료가 없어요</h1>
              <p className="mt-2 text-[13.5px] text-muted-foreground">판매 실적과 광고 보고서를 넣거나 PC 자동 수집을 켜면 매출, 순익, 재고가 여기에 모여요.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Btn tone="main" onClick={() => setTab('import')}>자료 넣기</Btn>
                <Btn onClick={() => switchDemo(true)}>예시로 먼저 보기</Btn>
              </div>
            </div>
          </Card>
        ) : (
          <Home ctx={ctx} />
        )
      ) : tab === 'months' ? (
        <Months ctx={ctx} />
      ) : tab === 'products' ? (
        <Products ctx={ctx} />
      ) : tab === 'purchases' ? (
        <Purchases ctx={ctx} />
      ) : tab === 'calc' ? (
        <Calculator ctx={ctx} />
      ) : tab === 'costs' ? (
        <Costs ctx={ctx} />
      ) : (
        <ImportTab ctx={ctx} />
      )}
    </div>
  );
}

function RangePicker({ data, onPick, busy }: { data: Summary; onPick: (r: Range) => void; busy: boolean }) {
  const { from, to } = data.range;
  const today = kstTodayDate();
  // 끝난 날까지만 센다. 오늘은 따로 고른다
  const last = [data.lastDate ?? today, addDays(today, -1)].sort()[0];
  const first = data.firstDate ?? from;
  const month = `${last.slice(0, 7)}-01`;
  const prevEnd = addDays(month, -1);
  const presets: [string, Range][] = [
    ...(data.lastDate === today ? [['오늘', { from: today, to: today }] as [string, Range]] : []),
    ['최근 하루', { from: last, to: last }],
    ['7일', { from: addDays(last, -6), to: last }],
    ['15일', { from: addDays(last, -14), to: last }],
    ['30일', { from: addDays(last, -29), to: last }],
    ['이번 달', { from: month, to: last }],
    ['지난달', { from: `${prevEnd.slice(0, 7)}-01`, to: prevEnd }],
    ['전체', { from: first, to: last }],
  ];
  // 예시는 자료가 있는 첫날보다 앞을 못 고르므로 맞춰서 비교한다
  const clip = (d: string) => (data.demo && d < first ? first : d);
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={busy}>
      <div role="group" aria-label="기간" className="inline-flex flex-wrap rounded-[10px] p-[3px]" style={{ background: 'var(--panel)' }}>
        {presets.map(([name, r]) => {
          const on = clip(r.from) === from && r.to === to;
          return (
            <button key={name} type="button" aria-pressed={on} onClick={() => onPick(r)}
              className={`rounded-[8px] px-2.5 py-1 text-[12px] font-bold ${on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              style={on ? { background: 'var(--chip)' } : undefined}>
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 text-[12px]">
        <input type="date" aria-label="첫날" value={from} max={to} onChange={(e) => e.target.value && onPick({ from: e.target.value, to: e.target.value > to ? e.target.value : to })} className={inputClass} style={{ ...inputStyle, width: 134 }} />
        ~
        <input type="date" aria-label="마지막 날" value={to} min={from} onChange={(e) => e.target.value && onPick({ from: e.target.value < from ? e.target.value : from, to: e.target.value })} className={inputClass} style={{ ...inputStyle, width: 134 }} />
        <span className="num text-muted-foreground">{daysBetween(from, to)}일</span>
      </div>
    </div>
  );
}
