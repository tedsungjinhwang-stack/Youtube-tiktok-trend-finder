'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { TREND_LABEL, TREND_NEXT, TREND_ORDER, type TrendBoard, type TrendKey, type TrendRow, type TrendVideo } from '@/lib/mychannels/verdict';
import { runJob, sinceStart, waitForJob, type JobState } from '../radar/views/job';
import { Chip, ago, short } from '../radar/views/parts';

/**
 * 하락 진단 (유튜브 탭) — 내 채널만 떨어졌나, 같은 팩이 다 떨어졌나.
 * 하루 한 번 저절로 재고, 「다시 재기」로 바로 잴 수 있다 (AI 비용 없음). 표의 채널마다 붙는 칩(TrendChip)도 같은 자료를 쓴다.
 */

const URL_ = '/api/my-channels/trend';
const TONE: Record<TrendKey, 'red' | 'amber' | 'green' | 'plain'> = { only_me: 'red', both: 'red', market: 'amber', idle: 'amber', maybe: 'plain', up: 'green', ok: 'plain', few: 'plain' };

const pct = (r: number) => `${r >= 1 ? '+' : '−'}${Math.abs(Math.round((r - 1) * 100))}%`;

type Trend = {
  board: TrendBoard | null;
  loaded: boolean;
  busy: boolean;
  elapsed: number;
  err: string | null;
  /** 다시 재기. choice 가 있으면 그 채널의 비교 팩을 먼저 저장한다 */
  run: (choice?: { id: string; packs: string[] }) => void;
};

export function useTrend(enabled: boolean): Trend {
  const [board, setBoard] = useState<TrendBoard | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  const pick = (d: { trend?: TrendBoard | null }) => d.trend ?? null;

  const follow = useCallback(async (p: Promise<TrendBoard>) => {
    setBusy(true);
    setErr(null);
    try {
      const b = await p;
      if (alive.current) setBoard(b);
    } catch (e) {
      if (alive.current && (e as Error).message !== 'cancelled') setErr((e as Error).message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    alive.current = true;
    fetch(URL_, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { trend?: TrendBoard | null; job?: JobState | null }) => {
        if (!alive.current) return;
        setBoard(d.trend ?? null);
        if (d.job?.status === 'running') {
          setStartedAt(Date.now() - sinceStart(d.job) * 1000);
          follow(waitForJob(URL_, pick, () => alive.current));
        }
      })
      .catch(() => alive.current && setErr('진단을 불러오지 못했습니다 — 새로고침해 보세요'))
      .finally(() => alive.current && setLoaded(true));
    return () => {
      alive.current = false;
    };
  }, [enabled, follow]);

  useEffect(() => {
    if (!busy) return;
    const tick = () => setElapsed(Math.max(0, Math.round((Date.now() - startedAt) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [busy, startedAt]);

  const run: Trend['run'] = (choice) => {
    if (busy) return;
    setStartedAt(Date.now());
    follow(
      choice
        ? (async () => {
            const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(choice) });
            const d = await r.json().catch(() => null);
            if (!d?.ok) throw new Error(d?.error ?? '비교 팩을 저장하지 못했습니다');
            return waitForJob(URL_, pick, () => alive.current);
          })()
        : runJob(URL_, pick, () => alive.current)
    );
  };
  return { board, loaded, busy, elapsed, err, run };
}

/** 표의 채널 줄에 붙는 칩 — 팩과 비슷하거나 아직 애매하면 조용히 비워 둔다 */
export function TrendChip({ row }: { row?: TrendRow }) {
  if (!row || ['ok', 'few', 'maybe'].includes(row.verdict.key)) return null;
  const { key, why, rel } = row.verdict;
  return (
    <Chip tone={TONE[key]} title={why}>
      {TREND_LABEL[key]}
      {rel != null && key !== 'market' && ` ${pct(rel)}`}
    </Chip>
  );
}

export function TrendPanel({ trend, ids }: { trend: Trend; ids: string[] }) {
  const { board, loaded, busy, elapsed, err, run } = trend;
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const rows = (board?.rows ?? []).filter((r) => ids.includes(r.id)).sort((a, b) => TREND_ORDER.indexOf(a.verdict.key) - TREND_ORDER.indexOf(b.verdict.key));
  const count = (k: TrendKey) => rows.filter((r) => r.verdict.key === k).length;
  const few = rows.filter((r) => r.verdict.key === 'few');
  const shown = all ? rows : rows.filter((r) => r.verdict.key !== 'few');

  return (
    <section className="card-surface theme-fade mt-[22px] rounded-[22px] px-[22px] py-4" aria-label="하락 진단">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <h2 className="text-[16px] font-extrabold tracking-[-0.02em]">하락 진단</h2>
        {TREND_ORDER.filter((k) => k !== 'few' && count(k) > 0).map((k) => (
          <Chip key={k} tone={TONE[k]}>
            {TREND_LABEL[k]} {count(k)}
          </Chip>
        ))}
        <span className="flex-1" />
        <button onClick={() => run()} disabled={busy} className="h-8 shrink-0 rounded-[10px] px-3 text-[12.5px] font-bold disabled:opacity-50" style={{ background: 'var(--chip)' }}>
          {busy ? `재는 중… ${elapsed}초` : '다시 재기'}
        </button>
      </div>
      <p className="mt-1 text-[12.5px] font-semibold leading-relaxed text-muted-foreground">
        내 채널만 떨어졌는지, 같은 팩이 다 떨어졌는지 — 최근 9일 영상과 그 전 4주 영상을, 구독자가 비슷한 같은 팩 채널과 같은 날 재서 견줍니다.
        {board && <span className="text-[color:var(--text-faint)]"> {ago(board.generatedAt)} 잼 · 하루 한 번 자동</span>}
      </p>
      {err && (
        <p role="alert" className="mt-2 text-[12.5px] font-semibold" style={{ color: 'var(--red)' }}>
          {err}
        </p>
      )}
      {!board && loaded && !busy && <p className="py-4 text-center text-[13px] font-semibold text-muted-foreground">아직 잰 적이 없습니다 — 「다시 재기」를 누르면 1분쯤 걸립니다.</p>}
      {!board && !loaded && <p className="py-4 text-center text-[13px] font-semibold text-muted-foreground">불러오는 중…</p>}

      {shown.length > 0 && (
        <ul className="mt-2.5">
          {shown.map((r) => (
            <li key={r.id} style={{ borderTop: '1px solid var(--hairline)' }}>
              <button onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 py-2.5 text-left">
                <span className="w-3 shrink-0 text-[11px] text-muted-foreground">{open === r.id ? '▾' : '▸'}</span>
                <span className="text-[14px] font-bold">{r.name}</span>
                <Chip tone={TONE[r.verdict.key]}>{TREND_LABEL[r.verdict.key]}</Chip>
                <span className="w-full pl-5 text-[12.5px] font-semibold text-muted-foreground sm:w-auto sm:min-w-0 sm:flex-1 sm:pl-0">{r.verdict.why}</span>
                {r.mine && r.mine.nBefore > 0 && r.mine.nRecent > 0 && (
                  <span className="num pl-5 text-[12.5px] font-bold sm:pl-0" title="영상 하나의 조회 중앙값: 그 전 4주 → 최근 9일. 최근 영상은 아직 덜 쌓여 원래 낮게 나옵니다">
                    {short(r.mine.before)} → {short(r.mine.recent)}
                  </span>
                )}
              </button>
              {open === r.id && <TrendDetail key={r.packs.join('|')} r={r} busy={busy} onPacks={(packs) => run({ id: r.id, packs })} />}
            </li>
          ))}
        </ul>
      )}
      {few.length > 0 && (
        <button onClick={() => setAll(!all)} className="mt-1 text-[12.5px] font-bold text-muted-foreground hover:text-foreground">
          {all ? '자료 부족한 채널 접기' : `자료 부족 ${few.length}곳 보기 — ${few.slice(0, 4).map((r) => r.name).join(' · ')}${few.length > 4 ? ' …' : ''}`}
        </button>
      )}
      {!!board?.errors.length && (
        <ul className="mt-2 space-y-0.5 text-[12px] font-semibold" style={{ color: 'var(--amber)' }}>
          {board.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VideoList({ label, items }: { label: string; items: (TrendVideo & { channel?: string; times?: number })[] }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0">
      <div className="mb-1 text-[11.5px] font-extrabold text-[color:var(--text-faint)]">{label}</div>
      <ul className="space-y-1">
        {items.map((v) => (
          <li key={v.id} className="flex items-baseline gap-2">
            <span className="num w-[52px] shrink-0 text-right text-[12.5px] font-extrabold">{short(v.views)}</span>
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 text-[12.5px] font-semibold leading-snug hover:underline">
              {v.title}
              <span className="text-[color:var(--text-faint)]">
                {' '}
                · {v.channel ? `${v.channel} · 평소 ${v.times}배` : `${Math.round(v.ageDays)}일 전`}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrendDetail({ r, busy, onPacks }: { r: TrendRow; busy: boolean; onPacks: (packs: string[]) => void }) {
  const facts = [
    r.market != null && `팩 전체 하루 조회 ${Math.abs(r.market - 1) < 0.05 ? '그대로' : pct(r.market)} (최근 7일 ÷ 그 전 2주)`,
    r.daily ? `내 채널 하루 조회 ${short(r.daily.before)} → ${short(r.daily.now)} (${pct(r.daily.ratio)})` : `내 채널 하루 조회는 기록 ${r.historyDays}일째 — 15일이 쌓이면 나옵니다`,
    ...r.changes,
  ].filter(Boolean) as string[];
  return (
    <div className="mb-3 space-y-3 rounded-[14px] px-4 py-3" style={{ background: 'var(--subtle)' }}>
      <p className="text-[13px] font-bold leading-relaxed">{TREND_NEXT[r.verdict.key]}</p>
      <ul className="flex flex-wrap gap-1.5">
        {facts.map((f) => (
          <li key={f} className="rounded-md px-2 py-0.5 text-[12px] font-semibold" style={{ background: 'var(--chip)' }}>
            {f}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 md:grid-cols-2">
        <VideoList label="내 최근 영상 — 잘 된 것" items={r.best} />
        <VideoList label="내 최근 영상 — 안 된 것" items={r.worst} />
      </div>
      <VideoList label="같은 팩에서 지금 통하는 영상" items={r.peerHits} />
      <PackPicker r={r} busy={busy} onSave={onPacks} />
    </div>
  );
}

function PackPicker({ r, busy, onSave }: { r: TrendRow; busy: boolean; onSave: (packs: string[]) => void }) {
  const [names, setNames] = useState<string[] | null>(null);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(r.packs);
  const [failed, setFailed] = useState(false);
  const show = async () => {
    setOpen(!open);
    if (names) return;
    setFailed(false);
    try {
      setNames((await (await fetch(`${URL_}?packs=1`, { cache: 'no-store' })).json()).packs ?? []);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="text-[12px] font-semibold text-[color:var(--text-faint)]">
      비교 대상 — {r.packs.length ? `${r.packs.join(' · ')} ${r.form === 'long' ? '롱폼' : '쇼츠'} 채널 ${r.peers}곳${r.packsChosen ? '' : ' (카테고리로 짐작)'}` : '아직 없음'}{' '}
      <button onClick={show} className="font-bold text-foreground underline underline-offset-2">
        {open ? '닫기' : '팩 바꾸기'}
      </button>
      {open && failed && <p className="mt-1" style={{ color: 'var(--red)' }}>팩 목록을 불러오지 못했습니다 — 닫았다 다시 열어 보세요</p>}
      {open && names && (
        <div className="mt-2 space-y-2">
          <div className="flex max-h-[180px] flex-wrap gap-1 overflow-y-auto">
            {names.map((n) => {
              const on = sel.includes(n);
              return (
                <button
                  key={n}
                  aria-pressed={on}
                  onClick={() => setSel(on ? sel.filter((x) => x !== n) : [...sel, n])}
                  className="rounded-md px-2 py-1 text-[12px] font-bold"
                  style={on ? { background: 'var(--accent-solid)', color: 'var(--on-accent, #fff)' } : { background: 'var(--chip)', color: 'var(--text-tertiary)' }}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <button onClick={() => onSave(sel)} disabled={busy || sel.length > 8} className="h-8 rounded-[10px] bg-brand px-3 text-[12.5px] font-bold text-brand-foreground disabled:opacity-50">
            {sel.length > 8 ? '8개까지 고를 수 있습니다' : sel.length ? '이 팩으로 다시 재기' : '카테고리로 짐작하게 두고 다시 재기'}
          </button>
        </div>
      )}
    </div>
  );
}
