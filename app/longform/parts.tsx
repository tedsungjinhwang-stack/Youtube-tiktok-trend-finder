'use client';

import { useEffect, useRef, useState } from 'react';
import { nf } from '@/app/trends/ui';
import { AI_LABEL, COUNTRY_LABEL, type Country, type LfChannel, type LfVideo } from '@/lib/longform/types';

/** 3,440 · 5.2만 · 708만 · 1.2억 */
export function num(n: number | null | undefined): string {
  if (n == null) return '비공개';
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1).replace(/\.0$/, '')}억`;
  if (n >= 10_000_000) return `${nf.format(Math.round(n / 10_000))}만`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}만`;
  return nf.format(Math.round(n));
}
export const times = (x: number | null | undefined) => (x == null ? '-' : `${x >= 100 ? nf.format(Math.round(x)) : x.toFixed(1)}배`);
export const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(Math.round(s % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
export const since = (sec: number) => {
  const h = (Date.now() / 1000 - sec) / 3600;
  return h < 1 ? '방금' : h < 24 ? `${Math.floor(h)}시간 전` : `${Math.floor(h / 24)}일 전`;
};
const KST = 9 * 3600;
/** 초 → 한국 날짜 'YYYY-MM-DD' */
export const dayOf = (sec: number) => new Date((sec + KST) * 1000).toISOString().slice(0, 10);
export const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
export const mdLong = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8, 10))}일`;
export const countries = (r: string[]) => r.map((x) => COUNTRY_LABEL[x as Country] ?? x).join('·') || '기타 나라';
export const diff = (c: LfChannel) => (c.s != null && c.ps != null ? c.s - c.ps : null);
export const streak = (v: LfVideo) => (v.k > 1 ? `${mdLong(v.fd)}부터 ${v.k}일 연속${v.px ? ` · 전날 ${times(v.px)}` : ''}` : `${mdLong(v.fd)} 첫 급상승`);

export function Thumb({ id, sec, className = '' }: { id: string; sec?: number; className?: string }) {
  return (
    <span className={`relative block aspect-video shrink-0 overflow-hidden rounded-lg ${className}`} style={{ background: 'var(--chip)' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" />
      {sec != null && <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[11px] font-bold leading-[18px] text-white">{clock(sec)}</span>}
    </span>
  );
}

export function Avatar({ src, size, square }: { src: string | null; size: number; square?: boolean }) {
  return (
    <span className={`block shrink-0 overflow-hidden ${square ? 'rounded-lg' : 'rounded-full'}`} style={{ width: size, height: size, background: 'var(--chip)' }}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
      )}
    </span>
  );
}

/** 기준 설명 — 누르면 열린다 (휴대폰에서도 보이게 마우스 올림에 기대지 않는다) */
export function Info({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  return (
    <span ref={box} className="relative inline-flex">
      <button
        aria-label="기준 설명"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid h-5 w-5 place-items-center rounded-full border text-[11px] font-bold text-muted-foreground hover:text-foreground"
        style={{ borderColor: 'var(--border-dashed)' }}
      >
        i
      </button>
      {open && (
        <span
          className="absolute right-0 top-7 z-30 block w-[min(300px,80vw)] whitespace-normal rounded-xl border p-3 text-left text-[12.5px] font-medium leading-relaxed text-foreground shadow-lg"
          style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}
        >
          {children}
        </span>
      )}
    </span>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: readonly (readonly [T, string])[] }) {
  return (
    <div className="flex gap-1 overflow-x-auto" role="tablist">
      {items.map(([k, label]) => (
        <button
          key={k}
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={'shrink-0 border-b-2 px-2 py-1.5 text-[13px] font-bold ' + (value === k ? 'text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}
          style={value === k ? { borderColor: 'var(--accent-solid)' } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, string])[] }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 max-w-full rounded-[10px] border px-2.5 text-[13px] font-bold text-foreground"
      style={{ background: 'var(--surface-input)', borderColor: 'var(--line)' }}
    >
      {options.map(([k, t]) => (
        <option key={k} value={k}>
          {t}
        </option>
      ))}
    </select>
  );
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border p-4 sm:p-5 ${className}`} style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}>
      {children}
    </section>
  );
}

export const Chip = ({ children, strong }: { children: React.ReactNode; strong?: boolean }) => (
  <span
    className={'inline-block rounded-md px-1.5 py-0.5 text-[12px] font-bold ' + (strong ? 'text-foreground' : 'text-muted-foreground')}
    style={{ background: strong ? 'color-mix(in srgb, var(--accent-solid) 20%, transparent)' : 'var(--chip)' }}
  >
    {children}
  </span>
);

export const makeText = (c: LfChannel) => [c.tp.join(', '), c.ai ? AI_LABEL[c.ai] : null].filter(Boolean).join(' · ');

export type Bar = { key: string; label: string; value: number; text: string; on: boolean; disabled?: boolean; tip: string };

/** 막대 그래프 — 한 가지 값만 그린다. 누르면 onPick */
export function Bars({ bars, onPick, height = 130, minWidth = 30, labels = true }: { bars: Bar[]; onPick?: (key: string) => void; height?: number; minWidth?: number; labels?: boolean }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollLeft = box.current.scrollWidth;
  }, [bars.length]);
  return (
    <div ref={box} className="overflow-x-auto pb-1">
      <div className="flex items-end gap-1.5" style={{ minWidth: bars.length * (minWidth + 6) }}>
        {bars.map((b) => (
          <button
            key={b.key}
            title={b.tip}
            aria-label={b.tip}
            aria-pressed={b.on}
            disabled={b.disabled || !onPick}
            onClick={() => onPick?.(b.key)}
            className="group flex flex-1 flex-col items-center disabled:cursor-default"
            style={{ maxWidth: 64, minWidth }}
          >
            {labels && <span className={'text-[11px] font-bold tabular-nums ' + (b.on ? 'text-foreground' : 'text-muted-foreground')}>{b.text}</span>}
            <span className="mt-1 flex w-full items-end justify-center" style={{ height }}>
              <span
                className="block w-[70%] max-w-[28px] rounded-t-[4px] group-hover:opacity-80"
                style={{ height: b.value ? Math.max(3, (b.value / max) * height) : 0, background: b.on ? 'var(--accent-solid)' : 'color-mix(in srgb, var(--accent-solid) 38%, var(--panel))' }}
              />
            </span>
            <span className={'w-full border-t pt-1 text-center text-[11px] tabular-nums ' + (b.on ? 'font-bold text-foreground' : 'text-muted-foreground')} style={{ borderColor: 'var(--line)' }}>
              {b.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
