'use client';

import { useState } from 'react';
import { breakEvenRoas, derive, feeOf, productLabel, VAT } from '@/lib/coupang/calc';
import { makeXlsx } from '@/lib/coupang/sheet';
import { EXPENSE_KINDS, NO_OPTION, type Settings } from '@/lib/coupang/types';
import { kstTodayDate } from '@/lib/kst';
import { Btn, Card, type Ctx, Empty, Field, inputClass, inputStyle, Money, Name, num, NumCell, parseNum, pct, ProductSelect, rowLine, Tag, td, th, won } from './ui';

export function download(name: string, bytes: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ─────────────── 월별 정산 ─────────────── */

export function Months({ ctx }: { ctx: Ctx }) {
  const { data } = ctx;
  const rows = data.months.map((m) => ({ ...m, ...derive(m, data.settings) }));
  return (
    <Card title="월별 정산" note="정산액과 순익은 추정이에요. 지금 적힌 원가·수수료율로 지난달까지 계산해요">
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>{['월', '순판매', '매출', '수수료', '물류비', '청구 광고비', '정산액', '매입원가', '기타비용', '운영순익', '마진율', 'ROAS'].map((h, i) => <th key={h} className={`${th} ${i ? '' : '!px-0 !text-left'}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="row-hover" style={rowLine}>
                  <td className={`${td} !px-0 !text-left font-bold`}>{r.month.replace('-', '년 ')}월</td>
                  <td className={td}>{num(r.netQty)}</td>
                  <td className={td}>{num(r.net)}</td>
                  <td className={td}>{num(r.fee)}</td>
                  <td className={td}>{num(r.logistics)}</td>
                  <td className={td}>{num(r.adBilled)}</td>
                  <td className={td}><Money v={r.settle} /></td>
                  <td className={td}>{num(r.cogs)}</td>
                  <td className={td}>{num(r.expense)}</td>
                  <td className={`${td} font-bold`}><Money v={r.profit} /></td>
                  <td className={td}>{pct(r.margin)}</td>
                  <td className={td}>{pct(r.roas, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>판매 자료를 넣으면 달마다 정리돼요</Empty>
      )}
    </Card>
  );
}

/* ─────────────── 상품·원가 ─────────────── */

export function Products({ ctx }: { ctx: Ctx }) {
  const { data, act } = ctx;
  const [q, setQ] = useState('');
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const word = q.trim().toLowerCase();
  const list = data.products.filter(
    (p) => p.optionId !== NO_OPTION && (showHidden || !p.hidden) && (!onlyEmpty || !p.unitCost) && (!word || `${p.productName} ${p.optionName} ${p.optionId}`.toLowerCase().includes(word))
  );
  const set = (optionId: string, patch: object) => act({ op: 'product', optionId, ...patch }, '저장했어요');
  const sheet = () =>
    download(
      '쿠팡_원가표.xlsx',
      makeXlsx([
        ['옵션ID', '상품명', '옵션명', '매입원가', '개당물류비', '수수료율'],
        ...data.products.filter((p) => p.optionId !== NO_OPTION).map((p) => [p.optionId, p.productName, p.optionName, p.unitCost || '', p.logistics || '', p.feeRate ?? '']),
      ]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  return (
    <div className="space-y-4">
      <SettingsCard key={JSON.stringify(data.settings)} ctx={ctx} />
      <Card
        title={<>상품·원가 <span className="num font-bold text-muted-foreground">{list.length}/{data.products.length}</span></>}
        note="칸을 고치고 엔터를 치면 저장돼요. 많으면 원가표를 받아 채운 뒤 「자료 넣기」에 올려 주세요"
        right={
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="상품명, 옵션 ID" aria-label="상품 찾기" className={inputClass} style={{ ...inputStyle, width: 150 }} />
            <label className="inline-flex items-center gap-1.5 text-[12px]"><input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} /> 원가 없는 것만</label>
            <label className="inline-flex items-center gap-1.5 text-[12px]"><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> 숨긴 것도</label>
            <Btn onClick={sheet} disabled={!data.products.length}>원가표 받기</Btn>
          </>
        }
      >
        {list.length ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>{['상품', '매입원가', '개당 물류비', '수수료 %', '현재고', '목표 ROAS %', ''].map((h, i) => <th key={i} className={`${th} ${i ? '' : '!px-0 !text-left'}`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {list.map((p) => {
                  const name = productLabel(p);
                  return (
                    <tr key={p.optionId} style={rowLine} className={p.hidden ? 'opacity-60' : ''}>
                      <td className="py-2"><Name p={p} id={p.optionId} /></td>
                      <td className={td}><NumCell label={`${name} 매입원가`} value={p.unitCost || null} empty="0" onSave={(v) => set(p.optionId, { unitCost: v ?? 0 })} allowNull /></td>
                      <td className={td}><NumCell label={`${name} 개당 물류비`} value={p.logistics || null} empty="0" onSave={(v) => set(p.optionId, { logistics: v ?? 0 })} allowNull /></td>
                      <td className={td}><NumCell label={`${name} 수수료율`} value={p.feeRate} empty={String(data.settings.feeRate)} decimals width={64} onSave={(v) => set(p.optionId, { feeRate: v })} allowNull /></td>
                      <td className={td}><NumCell label={`${name} 현재고`} value={p.stock} empty="모름" width={72} onSave={(v) => set(p.optionId, { stock: v })} allowNull /></td>
                      <td className={td}><NumCell label={`${name} 목표 ROAS`} value={p.targetRoas} empty={String(data.settings.targetRoas)} width={72} onSave={(v) => set(p.optionId, { targetRoas: v })} allowNull /></td>
                      <td className={td}>
                        <div className="flex justify-end gap-1.5">
                          <Btn onClick={() => act({ op: 'product', optionId: p.optionId, hidden: !p.hidden }, p.hidden ? '다시 보여요' : '숨겼어요')}>{p.hidden ? '보이기' : '숨기기'}</Btn>
                          {!data.options.some((o) => o.optionId === p.optionId) && (
                            <Btn tone="danger" onClick={() => window.confirm(`'${name}'을(를) 지울까요?`) && act({ op: 'productDelete', optionId: p.optionId }, '지웠어요')}>삭제</Btn>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{data.products.length ? '맞는 상품이 없어요' : '판매 자료를 넣으면 상품이 저절로 생겨요'}</Empty>
        )}
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act({ op: 'product', optionId: newId.trim(), productName: newName.trim() }, '상품을 추가했어요')) {
              setNewId('');
              setNewName('');
            }
          }}
        >
          <input value={newId} onChange={(e) => setNewId(e.target.value)} placeholder="옵션 ID (숫자)" aria-label="새 상품 옵션 ID" inputMode="numeric" className={`${inputClass} min-w-[130px] flex-1`} style={inputStyle} />
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="상품명" aria-label="새 상품명" className={`${inputClass} min-w-[150px] flex-[2]`} style={inputStyle} />
          <Btn type="submit" disabled={!/^\d{5,20}$/.test(newId.trim()) || !newName.trim()}>상품 직접 추가</Btn>
        </form>
      </Card>
    </div>
  );
}

function SettingsCard({ ctx }: { ctx: Ctx }) {
  const s = ctx.data.settings;
  const [v, setV] = useState({ feeRate: String(s.feeRate), payoutRate: String(s.payoutRate), targetRoas: String(s.targetRoas), reorderDays: String(s.reorderDays) });
  const [adVat, setAdVat] = useState(s.adVat);
  const n = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parseNum(x)])) as Record<keyof typeof v, number | null>;
  const ok = Object.values(n).every((x) => x !== null && Number.isFinite(x) && x >= 0) && n.feeRate! <= 60 && n.payoutRate! <= 100 && n.reorderDays! >= 1 && n.reorderDays! <= 365 && n.targetRoas! <= 10_000;
  const input = (k: keyof typeof v) =>
    function NumInput(id: string) {
      return <input id={id} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} inputMode="decimal" className={`${inputClass} num text-right`} style={inputStyle} />;
    };
  return (
    <Card title="기본값" note="상품마다 따로 적지 않은 칸은 이 값을 써요">
      <form
        className="grid grid-cols-2 items-start gap-3 lg:grid-cols-6"
        onSubmit={(e) => {
          e.preventDefault();
          const next: Settings = { feeRate: n.feeRate!, payoutRate: Math.round(n.payoutRate!), targetRoas: Math.round(n.targetRoas!), reorderDays: Math.round(n.reorderDays!), adVat };
          void ctx.act({ op: 'settings', ...next }, '기본값을 저장했어요');
        }}
      >
        <Field label="판매수수료 %" hint="카테고리마다 달라요. VAT 별도">{input('feeRate')}</Field>
        <Field label="빠른정산 지급 %">{input('payoutRate')}</Field>
        <Field label="목표 ROAS %">{input('targetRoas')}</Field>
        <Field label="재고 며칠치 채울지">{input('reorderDays')}</Field>
        <Field label="광고비">{(id) => <label className="flex items-center gap-1.5 py-1.5 text-[13px]"><input id={id} type="checkbox" checked={adVat} onChange={(e) => setAdVat(e.target.checked)} /> VAT 10% 더하기</label>}</Field>
        <div className="lg:pt-[22px]"><Btn type="submit" tone="main" disabled={!ok}>기본값 저장</Btn></div>
      </form>
    </Card>
  );
}

/* ─────────────── 구매 장부 ─────────────── */

export function Purchases({ ctx }: { ctx: Ctx }) {
  const { data, act } = ctx;
  const [f, setF] = useState({ date: kstTodayDate(), optionId: '', qty: '', unitCost: '', memo: '' });
  const [setCost, setSetCost] = useState(true);
  const qty = parseNum(f.qty);
  const cost = parseNum(f.unitCost);
  const ok = f.optionId && f.date && qty !== null && qty > 0 && cost !== null && cost >= 0;
  const waiting = data.purchases.filter((p) => p.status === 'ORDERED');
  return (
    <div className="space-y-4">
      <Card title="사입 적기" note="입고 대기로 들어가고, 물건이 오면 「입고」를 눌러 재고에 더해요">
        <form
          className="grid grid-cols-2 gap-3 lg:grid-cols-[150px_2fr_1fr_1fr_2fr_auto] lg:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (ok && (await act({ op: 'purchase', date: f.date, optionId: f.optionId, qty, unitCost: cost, memo: f.memo, setCost }, '사입을 적었어요'))) setF({ ...f, qty: '', memo: '' });
          }}
        >
          <Field label="날짜">{(id) => <input id={id} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputClass} style={inputStyle} />}</Field>
          <Field label="상품">{(id) => <ProductSelect id={id} data={data} value={f.optionId} none="상품 고르기" onChange={(optionId) => setF({ ...f, optionId, unitCost: String(ctx.product(optionId)?.unitCost || '') })} />}</Field>
          <Field label="수량">{(id) => <input id={id} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} inputMode="numeric" className={`${inputClass} num text-right`} style={inputStyle} />}</Field>
          <Field label="개당 원가">{(id) => <input id={id} value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: e.target.value })} inputMode="numeric" className={`${inputClass} num text-right`} style={inputStyle} />}</Field>
          <Field label="메모">{(id) => <input id={id} value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="3차, 거래처 등" className={inputClass} style={inputStyle} />}</Field>
          <Btn type="submit" tone="main" disabled={!ok} className="self-end">적기</Btn>
        </form>
        <label className="mt-3 inline-flex items-center gap-1.5 text-[12.5px]">
          <input type="checkbox" checked={setCost} onChange={(e) => setSetCost(e.target.checked)} /> 이 원가를 상품 원가로도 쓰기 (지난 기간 순익도 새 원가로 다시 계산돼요)
        </label>
      </Card>
      <Card title="구매 장부" note={waiting.length ? `입고 대기 ${waiting.length}건 · ${won(waiting.reduce((n, p) => n + p.qty * p.unitCost, 0))}` : undefined}>
        {data.purchases.length ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>{['상품', '날짜', '수량', '개당 원가', '금액', '상태', '메모', ''].map((h, i) => <th key={i} className={`${th} ${i ? '' : '!px-0 !text-left'}`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {data.purchases.map((p) => (
                  <tr key={p.id} className="row-hover" style={rowLine}>
                    <td className="py-2"><Name p={ctx.product(p.optionId)} id={p.optionId} /></td>
                    <td className={td}>{p.date}</td>
                    <td className={td}>{num(p.qty)}</td>
                    <td className={td}>{num(p.unitCost)}</td>
                    <td className={td}>{num(p.qty * p.unitCost)}</td>
                    <td className={td}><Tag tone={p.status === 'ORDERED' ? 'amber' : 'green'}>{p.status === 'ORDERED' ? '입고 대기' : '입고 완료'}</Tag></td>
                    <td className={`${td} max-w-[180px] truncate`}>{p.memo}</td>
                    <td className={td}>
                      <div className="flex justify-end gap-1.5">
                        {p.status === 'ORDERED' && <Btn onClick={() => act({ op: 'purchaseReceive', id: p.id }, ctx.product(p.optionId)?.stock == null ? '입고로 바꿨어요. 현재고를 한 번 적어 두면 다음부터 더해져요' : `재고에 ${num(p.qty)}개를 더했어요`)}>입고</Btn>}
                        <Btn tone="danger" onClick={() => window.confirm('이 사입 기록을 지울까요? 이미 더한 재고는 그대로 남아요.') && act({ op: 'purchaseDelete', id: p.id }, '지웠어요')}>삭제</Btn>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>아직 적은 사입이 없어요</Empty>
        )}
      </Card>
    </div>
  );
}

/* ─────────────── 마진 계산기 ─────────────── */

export function Calculator({ ctx }: { ctx: Ctx }) {
  const s = ctx.data.settings;
  const [pick, setPick] = useState('');
  const [f, setF] = useState({ price: '', cost: '', ship: '', fee: String(s.feeRate), coupon: '', roas: String(s.targetRoas), want: '10' });
  const v = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, parseNum(x) ?? 0])) as Record<keyof typeof f, number>;
  const valid = Object.values(v).every((x) => Number.isFinite(x) && x >= 0) && v.price > 0;
  const fee = feeOf(v.price, v.fee);
  const margin = v.price - v.coupon - fee - v.ship - v.cost;
  const end = breakEvenRoas(v.price, { unitCost: v.cost + v.coupon, logistics: v.ship, feeRate: v.fee }, s.adVat);
  const room = margin - (v.price * v.want) / 100;
  const need = room > 0 ? ((v.price * (s.adVat ? VAT : 1)) / room) * 100 : null;
  const adPer = v.roas > 0 ? (v.price / (v.roas / 100)) * (s.adVat ? VAT : 1) : 0;
  const field = (k: keyof typeof f, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <input id={id} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode="decimal" className={`${inputClass} num text-right`} style={inputStyle} />}
    </Field>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Card title="마진 계산기">
        <Field label="상품에서 가져오기">
          {(id) => (
            <ProductSelect
              id={id}
              data={ctx.data}
              value={pick}
              none="직접 적기"
              onChange={(optionId) => {
                setPick(optionId);
                const p = ctx.product(optionId);
                const o = ctx.data.options.find((x) => x.optionId === optionId);
                const q = o ? o.qty - o.cancelQty : 0;
                if (p) setF({ ...f, price: o && q > 0 ? String(Math.round((o.gross - o.cancel) / q)) : '', cost: String(p.unitCost || ''), ship: String(p.logistics || ''), fee: String(p.feeRate ?? s.feeRate), coupon: o && q > 0 && o.coupon ? String(Math.round(o.coupon / q)) : '' });
              }}
            />
          )}
        </Field>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {field('price', '판매가')}
          {field('cost', '매입원가')}
          {field('ship', '개당 물류비')}
          {field('fee', '판매수수료 %', 'VAT 별도')}
          {field('coupon', '개당 쿠폰')}
          {field('want', '남기고 싶은 마진 %')}
          {field('roas', '지금 광고 ROAS %')}
        </div>
      </Card>
      <Card title="결과">
        {valid ? (
          <dl className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
            {(
              [
                ['개당 마진 (광고 전)', <Money key="a" v={margin} unit="원" />, `판매가의 ${pct((margin / v.price) * 100)} · 수수료 ${won(fee)}`],
                ['본전 ROAS', end === null ? '광고하면 손해' : pct(end, 0), '이보다 낮으면 팔수록 손해예요'],
                [`마진 ${v.want}% 남기려면`, need === null ? '광고로는 안 돼요' : pct(need, 0), '필요한 최소 ROAS'],
                [`ROAS ${num(v.roas)}%일 때 개당 순익`, v.roas > 0 ? <Money key="b" v={margin - adPer} unit="원" /> : '-', v.roas > 0 ? `개당 광고비 ${won(adPer)}${s.adVat ? ' (VAT 포함)' : ''}` : 'ROAS를 적어 주세요'],
              ] as [string, React.ReactNode, string][]
            ).map(([k, value, sub]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 py-3" style={{ borderColor: 'var(--hairline)' }}>
                <dt className="text-[13px]">{k}<div className="text-[11.5px] text-muted-foreground">{sub}</div></dt>
                <dd className="shrink-0 text-[18px] font-extrabold">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <Empty>판매가를 적으면 바로 계산돼요</Empty>
        )}
      </Card>
    </div>
  );
}

/* ─────────────── 비용 ─────────────── */

export function Costs({ ctx }: { ctx: Ctx }) {
  const { data, act } = ctx;
  const [f, setF] = useState({ date: kstTodayDate(), kind: EXPENSE_KINDS[0] as (typeof EXPENSE_KINDS)[number], optionId: '', amount: '', memo: '' });
  const amount = parseNum(f.amount);
  const ok = f.date && amount !== null && Number.isFinite(amount) && amount > 0;
  return (
    <div className="space-y-4">
      <Card title="비용 적기" note="「쿠폰」은 매출에서 빼고, 나머지는 기타비용으로 순익에서 빼요. 판매 파일에 쿠폰 칸이 있으면 여기 또 적지 마세요">
        <form
          className="grid grid-cols-2 gap-3 lg:grid-cols-[150px_120px_2fr_1fr_2fr_auto] lg:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (ok && (await act({ op: 'expense', date: f.date, kind: f.kind, optionId: f.optionId || null, amount, memo: f.memo }, '비용을 적었어요'))) setF({ ...f, amount: '', memo: '' });
          }}
        >
          <Field label="날짜">{(id) => <input id={id} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputClass} style={inputStyle} />}</Field>
          <Field label="종류">{(id) => <select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })} className={inputClass} style={inputStyle}>{EXPENSE_KINDS.map((k) => <option key={k}>{k}</option>)}</select>}</Field>
          <Field label="상품">{(id) => <ProductSelect id={id} data={data} value={f.optionId} onChange={(optionId) => setF({ ...f, optionId })} none="전체 공통" />}</Field>
          <Field label="금액">{(id) => <input id={id} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="numeric" className={`${inputClass} num text-right`} style={inputStyle} />}</Field>
          <Field label="메모">{(id) => <input id={id} value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} className={inputClass} style={inputStyle} />}</Field>
          <Btn type="submit" tone="main" disabled={!ok} className="self-end">적기</Btn>
        </form>
      </Card>
      <Card title="비용 목록" note={`${data.range.from} ~ ${data.range.to} · ${won(data.expenses.reduce((n, e) => n + e.amount, 0))}`}>
        {data.expenses.length ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{['날짜', '종류', '상품', '금액', '메모', ''].map((h, i) => <th key={i} className={`${th} ${i === 0 ? '!px-0 !text-left' : i === 2 ? '!text-left' : ''}`}>{h}</th>)}</tr></thead>
              <tbody>
                {data.expenses.map((e) => (
                  <tr key={e.id} className="row-hover" style={rowLine}>
                    <td className={`${td} !px-0 !text-left`}>{e.date}</td>
                    <td className={td}>{e.kind}</td>
                    <td className="px-2.5 py-2 text-[13px]">{e.optionId ? productLabel(ctx.product(e.optionId), e.optionId) : '전체 공통'}</td>
                    <td className={td}>{num(e.amount)}</td>
                    <td className={`${td} max-w-[220px] truncate`}>{e.memo}</td>
                    <td className={td}><Btn tone="danger" onClick={() => window.confirm(`${e.date} ${e.kind} ${won(e.amount)}을 지울까요?`) && act({ op: 'expenseDelete', id: e.id }, '지웠어요')}>삭제</Btn></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>이 기간에 적은 비용이 없어요</Empty>
        )}
      </Card>
    </div>
  );
}
