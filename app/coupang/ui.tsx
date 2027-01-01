'use client';

import { useEffect, useId, useState } from 'react';
import type { Edit } from '@/lib/coupang/schema';
import type { Product, Summary } from '@/lib/coupang/types';

/* ─────────────── 숫자 표기 ─────────────── */

const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
export const num = (n: number) => nf.format(Math.round(n) || 0);
export const won = (n: number) => `${num(n)}원`;
export const pct = (n: number | null, digits = 1) => (n === null ? '-' : `${n.toFixed(digits)}%`);
/** 차트 축처럼 좁은 자리: 1,234만 */
export const short = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e8) return `${(n / 1e8).toFixed(a >= 1e9 ? 0 : 1)}억`;
  if (a >= 1e4) return `${num(n / 1e4)}만`;
  return num(n);
};
export const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;

/* ─────────────── 서버 부르기 ─────────────── */

export async function call<T>(url: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const res = await fetch(url, {
    method,
    cache: 'no-store',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  // 로그인이 풀리면 로그인 화면(HTML)이 돌아온다
  if (!res.headers.get('content-type')?.includes('json')) throw new Error('로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요');
  const json = (await res.json()) as { success: boolean; data?: T; error?: string };
  if (!json.success) throw new Error(json.error ?? '잠시 뒤 다시 해 주세요');
  return json.data as T;
}

export type Ctx = {
  data: Summary;
  product: (id: string) => Product | undefined;
  /** 저장하고 다시 읽는다. 성공하면 true */
  act: (edit: Edit, done?: string) => Promise<boolean>;
  go: (tab: TabKey) => void;
  reload: () => Promise<void>;
};
export type TabKey = 'home' | 'months' | 'products' | 'purchases' | 'calc' | 'costs' | 'import';

/* ─────────────── 조각 ─────────────── */

export function Card({ title, note, right, children, className = '' }: { title?: React.ReactNode; note?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card-surface theme-fade min-w-0 rounded-[22px] p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-[15px] font-extrabold">{title}</h2>
            {note && <p className="mt-0.5 text-[12px] text-muted-foreground">{note}</p>}
          </div>
          {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-[10px] p-[3px]" style={{ background: 'var(--subtle)' }}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`rounded-[8px] px-2.5 py-1 text-[12px] font-bold ${v === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          style={v === value ? { background: 'var(--chip)', boxShadow: 'var(--shadow)' } : undefined}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function Btn({ tone = 'plain', className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'plain' | 'main' | 'danger' }) {
  const style =
    tone === 'main'
      ? { background: 'var(--accent-solid)', color: 'var(--on-accent)' }
      : { background: 'var(--chip)', color: tone === 'danger' ? 'var(--red)' : undefined };
  return (
    <button
      type="button"
      {...p}
      className={`inline-flex shrink-0 items-center justify-center rounded-[10px] px-3 py-1.5 text-[12.5px] font-bold disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      style={style}
    />
  );
}

export const inputClass = 'h-[34px] w-full rounded-[10px] border px-2.5 py-1.5 text-[13px] outline-none focus:border-[var(--accent-solid)]';
export const inputStyle = { background: 'var(--surface-input)', borderColor: 'var(--line)' } as const;

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[12px] font-bold text-muted-foreground">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-[11.5px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** "12,000" 처럼 적어도 숫자로 읽는다. 비었으면 null, 숫자가 아니면 NaN */
export function parseNum(s: string): number | null {
  const t = s.replace(/[,\s원%개]/g, '');
  return t === '' ? null : Number(t);
}

/** 표 안에서 바로 고치는 숫자 칸. 칸을 벗어나거나 엔터를 치면 저장 */
export function NumCell({ value, label, empty = '', allowNull, decimals, onSave, width = 84 }: {
  value: number | null;
  label: string;
  empty?: string;
  allowNull?: boolean;
  decimals?: boolean;
  onSave: (v: number | null) => Promise<boolean>;
  width?: number;
}) {
  const shown = value === null ? '' : decimals ? String(value) : num(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = async () => {
    const v = parseNum(text);
    const bad = v === null ? !allowNull : !Number.isFinite(v) || v < 0;
    const next = v === null || decimals ? v : Math.round(v);
    if (bad || next === value) return setText(shown);
    if (!(await onSave(next))) setText(shown);
  };
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setText(shown);
      }}
      inputMode="decimal"
      aria-label={label}
      placeholder={empty}
      className={`${inputClass} num text-right`}
      style={{ ...inputStyle, width }}
    />
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card-surface max-h-[90vh] w-full max-w-[440px] overflow-y-auto rounded-[22px] p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-[15px] font-extrabold">{title}</h2>
          <Btn onClick={onClose}>닫기</Btn>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-[14px] px-4 py-8 text-center text-[13px] text-muted-foreground" style={{ background: 'var(--subtle)' }}>{children}</p>;
}

export function Tag({ tone, children }: { tone: 'red' | 'amber' | 'green' | 'neutral'; children: React.ReactNode }) {
  const c = tone === 'neutral' ? { background: 'var(--neutral-bg)', color: 'var(--neutral-text)' } : { background: `var(--${tone}-bg)`, color: `var(--${tone})` };
  return <span className="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={c}>{children}</span>;
}

/** 손해는 빨강 + 마이너스 부호로 */
export function Money({ v, unit = '' }: { v: number; unit?: string }) {
  return <span style={v < 0 ? { color: 'var(--red)' } : undefined}>{num(v)}{unit}</span>;
}

export function ProductSelect({ id, data, value, onChange, none }: { id?: string; data: Summary; value: string; onChange: (v: string) => void; none: string }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} style={inputStyle}>
      <option value="">{none}</option>
      {data.products.filter((p) => !p.hidden || p.optionId === value).map((p) => (
        <option key={p.optionId} value={p.optionId}>
          {(p.productName || p.optionId) + (p.optionName ? ` · ${p.optionName}` : '')}
        </option>
      ))}
    </select>
  );
}

export const th = 'whitespace-nowrap px-2.5 py-2 text-right text-[11.5px] font-bold text-muted-foreground';
export const td = 'num whitespace-nowrap px-2.5 py-2 text-right text-[13px]';
export const rowLine = { borderTop: '1px solid var(--hairline)' } as const;

export function Name({ p, id, narrow }: { p?: Pick<Product, 'productName' | 'optionName'>; id: string; narrow?: boolean }) {
  return (
    <div className={`text-left ${narrow ? 'w-[120px] sm:w-[150px]' : 'min-w-[150px] max-w-[300px]'}`}>
      <div className="truncate text-[13px] font-bold" title={p?.productName || id}>{p?.productName || (id === '-' ? '옵션 없는 광고' : id)}</div>
      <div className="truncate text-[11.5px] text-muted-foreground">{p?.optionName || (id === '-' ? '' : id)}</div>
    </div>
  );
}
