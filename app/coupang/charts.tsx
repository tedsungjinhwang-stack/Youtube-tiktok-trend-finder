'use client';

import { useState } from 'react';
import { CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { md, num, pct, rowLine, short, td, th, won } from './ui';

/** KPI 카드 아래 작은 흐름선. 값은 카드 숫자가 말하고, 이건 모양만 보여 준다 */
export function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-8" />;
  const min = Math.min(0, ...values);
  const max = Math.max(...values, min + 1);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(30 - ((v - min) / (max - min)) * 28).toFixed(2)}`);
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="mt-2 h-8 w-full" aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export type TrendRow = { date: string; net: number | null; profit: number | null; ad: number | null };
const SERIES = [
  ['net', '매출', 'var(--viz-1)'],
  ['profit', '운영순익', 'var(--viz-3)'],
  ['ad', '청구 광고비', 'var(--viz-2)'],
] as const;

export function Trend({ rows }: { rows: TrendRow[] }) {
  const [table, setTable] = useState(false);
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted-foreground">
        {SERIES.map(([k, name, color]) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full" style={{ background: color }} />
            {name}
          </span>
        ))}
        <button type="button" onClick={() => setTable(!table)} className="ml-auto font-bold underline-offset-2 hover:underline">
          {table ? '그래프로 보기' : '표로 보기'}
        </button>
      </div>
      {table ? (
        <div className="max-h-[260px] overflow-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className={`${th} !text-left`}>날짜</th>
                {SERIES.map(([k, name]) => <th key={k} className={th}>{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.date} style={rowLine}>
                  <td className={`${td} !text-left`}>{r.date}</td>
                  {SERIES.map(([k]) => <td key={k} className={td}>{r[k] === null ? '자료 없음' : num(r[k]!)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-[260px]" role="img" aria-label="일별 매출, 운영순익, 청구 광고비 추이">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="date" tickFormatter={md} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} minTickGap={28} />
              <YAxis tickFormatter={short} tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} width={48} />
              <ReferenceLine y={0} stroke="var(--border-dashed)" />
              <Tooltip
                cursor={{ stroke: 'var(--border-hover)' }}
                content={({ active, payload }) => {
                  const r = payload?.[0]?.payload as TrendRow | undefined;
                  if (!active || !r) return null;
                  return (
                    <div className="card-surface rounded-[12px] px-3 py-2 text-[12px]">
                      <div className="mb-1 font-bold">{r.date}</div>
                      {SERIES.map(([k, name, color]) => (
                        <div key={k} className="flex items-center gap-2">
                          <span className="h-[3px] w-3 rounded-full" style={{ background: color }} />
                          <span className="text-muted-foreground">{name}</span>
                          <span className="num ml-auto pl-3 font-bold">{r[k] === null ? '자료 없음' : won(r[k]!)}</span>
                        </div>
                      ))}
                    </div>
                  );
                }}
              />
              {SERIES.map(([k, name, color]) => (
                <Line key={k} dataKey={k} name={name} stroke={color} strokeWidth={2} dot={rows.length < 2 ? { r: 4 } : false} activeDot={{ r: 4, stroke: 'var(--panel)', strokeWidth: 2 }} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export type Slice = { key: string; name: string; value: number; color: string };

export function Donut({ slices, total, label }: { slices: Slice[]; total: number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row xl:flex-col 2xl:flex-row">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} startAngle={90} endAngle={-270} stroke="var(--panel)" strokeWidth={2} isAnimationActive={false}>
              {slices.map((s) => <Cell key={s.key} fill={s.color} />)}
            </Pie>
            <Tooltip
              wrapperStyle={{ zIndex: 5 }}
              content={({ active, payload }) => {
                const s = payload?.[0]?.payload as Slice | undefined;
                if (!active || !s) return null;
                return (
                  <div className="card-surface max-w-[220px] rounded-[12px] px-3 py-2 text-[12px]">
                    <div className="font-bold">{s.name}</div>
                    <div className="num">{won(s.value)} · {pct((s.value / total) * 100)}</div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <div className="text-[11px] text-muted-foreground">{label}</div>
          <div className="num text-[15px] font-extrabold">{short(total)}</div>
        </div>
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-[12.5px]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate" title={s.name}>{s.name}</span>
            <span className="num shrink-0 font-bold">{pct((s.value / total) * 100)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
