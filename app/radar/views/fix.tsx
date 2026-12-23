'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CATEGORY_LABEL, type UnmatchedClip } from '@/lib/radar/types';
import type { MatchAdmin, WorkPick } from '@/lib/radar/fix';
import {
  assignVideoWorkAction,
  blockAliasAction,
  confirmGuessAction,
  matchAdminAction,
  rememberAliasAction,
  searchWorksAction,
  unblockAliasAction,
  unmatchVideoAction,
  workAliasesAction,
} from '../actions';
import { Chip, Empty, ago, short } from './parts';

/**
 * 작품 인식 직접 고치기.
 *  - WorkChip: 터진 영상 카드의 작품 이름. 누르면 「이 작품 아님」·「'#말'은 작품 아님」·「다른 작품으로」
 *  - UnmatchedRow: 막 뜨는 작품 아래 「작품을 못 찾은 급상승 쇼츠」 한 줄 — 작품 지정 · 작품 아님 · 해시태그 기억
 *  - WorkAliasFix: 막 뜨는 작품 카드의 「잘못 잡힘?」 — 이 작품으로 붙게 한 말들을 보고 막는다
 *  - MatchFixView: 작품 인식 관리 — 추정 목록, 배운 별칭, 막은 별칭
 */

const TMDB_IMG = process.env.NEXT_PUBLIC_TMDB_IMG_BASE || 'https://image.tmdb.org/t/p';

const POP_W = 280;

/**
 * 누른 자리 아래에 뜨는 작은 창. 카드들이 overflow-hidden 이라 카드 안에 그리면 잘린다
 * — body 에 띄우고 화면 밖으로 나가지 않게 자리를 맞춘다 (아래가 좁으면 위로).
 */
function Pop({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.current?.parentElement?.getBoundingClientRect();
      if (!r) return;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - POP_W - 8));
      const below = window.innerHeight - r.bottom;
      const up = below < 340 && r.top > below;
      setPos({
        left,
        width: POP_W,
        maxHeight: Math.max(160, (up ? r.top : below) - 12),
        ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {pos &&
        createPortal(
          // body 에 그려도 React 이벤트는 카드로 올라간다 — 카드가 눌린 걸로 되지 않게 막는다
          <div onClick={(e) => e.stopPropagation()}>
            <button aria-label="닫기" className="fixed inset-0 z-40 cursor-default" onClick={onClose} />
            <div className="card-surface fixed z-50 space-y-1.5 overflow-y-auto rounded-xl border p-2.5 text-[12.5px] shadow-lg" style={pos}>
              {children}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

const btn = 'block w-full rounded-lg px-2 py-1.5 text-left font-bold hover:bg-[var(--chip)] disabled:opacity-40';

const SAVE_FAIL = '저장하지 못했습니다 — 다시 눌러 주세요';

/** 다른 작품 찾기 (TMDB) → 고르면 onPick. words 는 누르면 바로 찾아 주는 단서 말 */
function WorkSearch({
  initial,
  words = [],
  busy: saving,
  onPick,
}: {
  initial: string;
  words?: string[];
  busy?: boolean;
  onPick: (w: WorkPick, remember: boolean) => void;
}) {
  const [q, setQ] = useState(initial);
  const [rows, setRows] = useState<WorkPick[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const run = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      setRows(await searchWorksAction(text));
    } catch {
      setRows(null);
      setFailed(true);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-1.5">
      {words.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11.5px] font-semibold text-[color:var(--text-faint)]">눌러서 찾기</span>
          {words.map((w) => (
            <button
              key={w}
              disabled={busy || saving}
              onClick={() => {
                setQ(w);
                run(w);
              }}
              className="max-w-full truncate rounded-md px-1.5 py-0.5 text-[12px] font-bold disabled:opacity-40"
              style={{ background: 'var(--chip)' }}
            >
              #{w}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          run(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="작품 이름"
          aria-label="작품 이름"
          className="h-8 min-w-0 flex-1 rounded-lg border-0 px-2 text-[12.5px] outline-none"
          style={{ background: 'var(--chip)' }}
          autoFocus
        />
        <button className="h-8 rounded-lg bg-brand px-2.5 text-[12px] font-bold text-brand-foreground disabled:opacity-60" disabled={busy || saving}>
          {busy ? '찾는 중' : '찾기'}
        </button>
      </form>
      {initial && (
        <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          ‘{initial}’ 도 앞으로 이 작품으로
        </label>
      )}
      {failed && <p className="text-[12px] font-semibold" style={{ color: 'var(--red)' }}>작품을 찾지 못했습니다 (TMDB 오류) — 다시 눌러 주세요</p>}
      {rows && rows.length === 0 && <p className="text-[12px] text-muted-foreground">그 이름의 작품이 없습니다 — 띄어쓰기를 바꾸거나 원제로 찾아 보세요</p>}
      <div className="max-h-[220px] space-y-1 overflow-y-auto">
        {rows?.map((w) => (
          <button
            key={`${w.mediaType}:${w.tmdbId}`}
            disabled={saving}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-bold hover:bg-[var(--chip)] disabled:opacity-40"
            onClick={() => onPick(w, remember)}
          >
            <span className="block h-[42px] w-[28px] shrink-0 overflow-hidden rounded" style={{ background: 'var(--chip)' }}>
              {w.posterPath && (
                // eslint-disable-next-line @next/next/no-img-element -- TMDB 포스터
                <img src={`${TMDB_IMG}/w92${w.posterPath}`} alt="" className="h-full w-full object-cover" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate">{w.title}</span>
              <span className="block text-[11px] font-semibold text-[color:var(--text-faint)]">
                {CATEGORY_LABEL[w.category]} {w.year ?? ''}
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const squash = (t: string) => t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

type RowState =
  | { k: 'idle' }
  | { k: 'search' }
  | { k: 'none' }
  /** 지정함 — workId 가 있으면 해시태그도 기억시킬 수 있다 */
  | { k: 'done'; title: string; workId: string | null };

/** 「작품을 못 찾은 급상승 쇼츠」 한 줄 */
export function UnmatchedRow({ clip }: { clip: UnmatchedClip }) {
  const [state, setState] = useState<RowState>({ k: 'idle' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [kept, setKept] = useState<string[]>([]);
  const act = async (fn: () => Promise<unknown>, next: RowState) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      setState(next);
    } catch {
      setErr(SAVE_FAIL);
    }
    setBusy(false);
  };
  const keep = async (word: string, workId: string) => {
    setBusy(true);
    setErr(null);
    try {
      await rememberAliasAction(word, workId);
      setKept((k) => [...k, word]);
    } catch {
      setErr(SAVE_FAIL);
    }
    setBusy(false);
  };
  const pick = (w: WorkPick) => {
    // 해시태그가 작품 이름 그대로면 물어볼 것 없이 기억한다
    const same = clip.words.find((t) => squash(t) === squash(w.title));
    act(
      async () => {
        await assignVideoWorkAction(clip.videoId, w, same);
        if (same) setKept([same]);
      },
      { k: 'done', title: w.title, workId: `${w.mediaType}:${w.tmdbId}` }
    );
  };
  const small = 'h-8 shrink-0 rounded-[10px] border border-input px-3 text-[12.5px] font-bold text-muted-foreground hover:text-foreground disabled:opacity-40';
  return (
    <li className="px-[22px] py-2.5" style={{ borderTop: '1px solid var(--hairline)' }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1 basis-[200px]">
          <a
            href={`https://www.youtube.com/shorts/${clip.videoId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate text-[14px] font-bold hover:underline"
            title={clip.title}
          >
            {clip.title}
          </a>
          <div className="truncate text-[12px] font-semibold text-[color:var(--text-faint)]">
            {clip.channel} · {ago(clip.publishedAt)} · <span className="num">{short(clip.views)}</span> 조회
          </div>
        </div>
        {(state.k === 'idle' || state.k === 'search') && (
          <div className="flex gap-1.5">
            <button className={small} disabled={busy} aria-expanded={state.k === 'search'} onClick={() => setState({ k: state.k === 'search' ? 'idle' : 'search' })}>
              {state.k === 'search' ? '닫기' : '작품 지정'}
            </button>
            <button className={small} disabled={busy} onClick={() => act(() => unmatchVideoAction(clip.videoId), { k: 'none' })}>
              작품 아님
            </button>
          </div>
        )}
        {state.k === 'none' && <span className="text-[12.5px] font-bold text-[color:var(--text-faint)]">작품 아님으로 뺐습니다</span>}
        {state.k === 'done' && (
          <span className="max-w-full truncate text-[12.5px] font-bold" style={{ color: 'var(--accent-solid)' }}>
            ✓ {state.title}
          </span>
        )}
      </div>

      {state.k === 'idle' && clip.guess && (
        <button
          className="mt-1.5 rounded-md px-1.5 py-0.5 text-[12px] font-bold disabled:opacity-40"
          style={{ background: 'var(--chip)' }}
          disabled={busy}
          onClick={() => act(() => confirmGuessAction(clip.videoId), { k: 'done', title: clip.guess!, workId: null })}
        >
          추정: {clip.guess} — 맞음
        </button>
      )}

      {state.k === 'search' && (
        <div className="mt-2 text-[12.5px]">
          <WorkSearch initial="" words={clip.words} busy={busy} onPick={(w) => pick(w)} />
        </div>
      )}

      {state.k === 'done' && state.workId && clip.words.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[12px]">
          <span className="font-semibold text-[color:var(--text-faint)]">앞으로 이 말이 붙으면 자동으로</span>
          {clip.words.map((w) => {
            const on = kept.includes(w);
            return (
              <button
                key={w}
                disabled={busy || on}
                onClick={() => keep(w, state.workId!)}
                className="max-w-full truncate rounded-md px-1.5 py-0.5 font-bold disabled:cursor-default"
                style={on ? { background: 'var(--accent-solid)', color: 'var(--on-accent, #fff)' } : { background: 'var(--chip)' }}
              >
                {on ? '✓ ' : '+ '}#{w}
              </button>
            );
          })}
          {kept.length > 0 && <span className="font-semibold text-[color:var(--text-faint)]">· 이미 올라온 영상은 다음 수집 때 붙습니다</span>}
        </div>
      )}
      {err && (
        <p className="mt-1 text-[12px] font-semibold" style={{ color: 'var(--red)' }}>
          {err}
        </p>
      )}
    </li>
  );
}

/** 터진 영상 카드의 작품 이름 — 누르면 고치기 */
export function WorkChip({
  videoId,
  work,
  guess,
  matchedBy,
}: {
  videoId: string;
  work: string | null;
  guess: string | null;
  matchedBy: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'menu' | 'search'>('menu');
  const [state, setState] = useState<{ work: string | null; guess: string | null; note?: string }>({ work, guess });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const act = async (fn: () => Promise<unknown>, next: typeof state) => {
    setBusy(true);
    setErr(false);
    try {
      await fn();
      setState(next);
      setOpen(false);
    } catch {
      setErr(true);
    }
    setBusy(false);
  };
  // 작품을 붙게 한 말 — 직접 고친 영상은 말이 아니라 '직접 지정'·'직접 뺌' 이 적혀 있다
  const keyword = matchedBy && !matchedBy.startsWith('직접 ') ? matchedBy : undefined;
  const label = state.work ?? (state.guess ? `추정: ${state.guess}` : null);
  return (
    <span className="relative block">
      <button
        onClick={() => {
          setMode(label ? 'menu' : 'search');
          setErr(false);
          setOpen(true);
        }}
        className="max-w-full truncate text-left text-[11.5px] font-bold hover:underline"
        style={{ color: state.work ? 'var(--accent-solid)' : 'var(--text-faint)' }}
        title="작품 고치기"
      >
        {label ?? state.note ?? '+ 작품 지정'}
      </button>
      {open && (
        <Pop onClose={() => setOpen(false)}>
          {mode === 'menu' ? (
            <>
              {matchedBy && <p className="px-2 text-[11.5px] font-semibold text-[color:var(--text-faint)]">근거: {matchedBy}</p>}
              {!state.work && state.guess && (
                <button className={btn} disabled={busy} onClick={() => act(() => confirmGuessAction(videoId), { work: state.guess, guess: null })}>
                  ✓ 맞음 — {state.guess} 로 확정
                </button>
              )}
              <button className={btn} disabled={busy} onClick={() => act(() => unmatchVideoAction(videoId), { work: null, guess: null, note: '작품 없음' })}>
                ✕ 이 영상은 작품 아님
              </button>
              {keyword && (
                <button className={btn} disabled={busy} onClick={() => act(() => blockAliasAction(keyword), { work: null, guess: null, note: '다시 찾는 중' })}>
                  ⊘ ‘{keyword}’ 는 작품 아님 (다른 영상에도)
                </button>
              )}
              <button className={btn} disabled={busy} onClick={() => setMode('search')}>
                ↺ 다른 작품으로…
              </button>
            </>
          ) : (
            <WorkSearch
              initial={keyword ?? ''}
              busy={busy}
              onPick={(w, remember) =>
                act(() => assignVideoWorkAction(videoId, w, remember ? keyword : undefined), {
                  work: w.title,
                  guess: null,
                })
              }
            />
          )}
          {err && (
            <p className="px-2 text-[12px] font-semibold" style={{ color: 'var(--red)' }}>
              {SAVE_FAIL}
            </p>
          )}
        </Pop>
      )}
    </span>
  );
}

/** 막 뜨는 작품 카드의 「잘못 잡힘?」 — 이 작품으로 붙게 한 말들 */
export function WorkAliasFix({ workId }: { workId: string }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ text: string; count: number }[] | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (open && !rows) workAliasesAction(workId).then(setRows).catch(() => setRows([]));
  }, [open, rows, workId]);
  return (
    <span className="relative inline-block">
      <button onClick={() => setOpen(true)} className="text-[11.5px] font-bold text-[color:var(--text-faint)] hover:text-foreground">
        잘못 잡힘?
      </button>
      {open && (
        <Pop onClose={() => setOpen(false)}>
          <p className="px-1 text-[11.5px] font-semibold text-muted-foreground">이 작품으로 붙게 한 말 — 작품이 아닌 말을 막으면 그 영상들을 다시 찾습니다</p>
          {!rows ? (
            <p className="px-1 text-[12px]">불러오는 중…</p>
          ) : rows.length === 0 ? (
            <p className="px-1 text-[12px]">직접 지정한 영상뿐입니다</p>
          ) : (
            rows.map((r) => (
              <div key={r.text} className="flex items-center justify-between gap-2 px-1">
                <span className="truncate font-bold">
                  {r.text} <span className="num font-semibold text-[color:var(--text-faint)]">{r.count}</span>
                </span>
                <button
                  disabled={done.has(r.text)}
                  onClick={async () => {
                    setErr(false);
                    try {
                      await blockAliasAction(r.text);
                      setDone((d) => new Set(d).add(r.text));
                    } catch {
                      setErr(true);
                    }
                  }}
                  className="shrink-0 rounded-lg px-2 py-1 text-[11.5px] font-bold hover:bg-[var(--chip)] disabled:opacity-40"
                >
                  {done.has(r.text) ? '막음' : '막기'}
                </button>
              </div>
            ))
          )}
          {err && (
            <p className="px-1 text-[12px] font-semibold" style={{ color: 'var(--red)' }}>
              {SAVE_FAIL}
            </p>
          )}
        </Pop>
      )}
    </span>
  );
}

/** 작품 인식 관리 */
export function MatchFixView() {
  const [data, setData] = useState<MatchAdmin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'guess' | 'learned' | 'blocked'>('guess');
  const load = () => matchAdminAction().then(setData).catch((e) => setErr((e as Error).message));
  useEffect(() => {
    load();
  }, []);

  if (err) return <Empty>불러오지 못했습니다 — {err}</Empty>;
  if (!data) return <Empty>불러오는 중…</Empty>;
  const s = data.stats;
  const tabs: { k: typeof tab; label: string; n: number }[] = [
    { k: 'guess', label: '추정 (확인 필요)', n: data.guesses.length },
    { k: 'learned', label: '배운·정한 별칭', n: data.learned.length },
    { k: 'blocked', label: '막은 별칭', n: data.blocked.length },
  ];
  return (
    <>
      <div className="mb-3">
        <h1 className="text-[26px] font-extrabold tracking-[-0.04em]">작품 인식</h1>
        <p className="mt-1 text-[13px] font-semibold text-muted-foreground">
          제목·설명란 해시태그·출처·영상 태그로 작품을 찾고, 같이 붙는 해시태그로 별칭을 배우고, 작품과 상관없는 채널에서만 나오는 말은 막습니다
        </p>
      </div>
      <div className="card-surface mb-3 rounded-xl border px-4 py-2.5 text-[13px] font-semibold">
        최근 14일 — 확정 <span className="num">{s.confident.toLocaleString('ko-KR')}</span> · 추정{' '}
        <span className="num">{s.guess.toLocaleString('ko-KR')}</span> · 작품 없음 <span className="num">{s.none.toLocaleString('ko-KR')}</span> · 직접 고침{' '}
        <span className="num">{s.locked.toLocaleString('ko-KR')}</span>
        <span className="ml-1 text-[12px] text-[color:var(--text-faint)]">(집계에는 확정만 씁니다)</span>
      </div>
      <div className="mb-3 flex gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className="h-8 rounded-[10px] px-3 text-[12.5px] font-bold"
            style={{ background: tab === t.k ? 'var(--accent-solid)' : 'var(--chip)', color: tab === t.k ? 'var(--on-accent, #fff)' : undefined }}
          >
            {t.label} <span className="num opacity-70">{t.n}</span>
          </button>
        ))}
      </div>

      {tab === 'guess' && (
        <div className="card-surface overflow-hidden rounded-[18px]">
          {data.guesses.length === 0 && <p className="p-5 text-center text-[13px] font-semibold text-muted-foreground">확인할 추정이 없습니다</p>}
          {data.guesses.map((g) => (
            <div key={g.id} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-0" style={{ borderColor: 'var(--chip)' }}>
              <div className="min-w-0 flex-1">
                <a href={`https://www.youtube.com/shorts/${g.id}`} target="_blank" rel="noopener noreferrer" className="block truncate text-[13px] font-bold hover:underline">
                  {g.title}
                </a>
                <div className="num text-[11.5px] font-semibold text-[color:var(--text-faint)]">
                  {short(g.views)}회 · {g.channel} · {ago(g.publishedAt)} · 근거 {g.by ?? '–'} ({g.score?.toFixed(1) ?? '–'}점)
                </div>
              </div>
              <div className="w-[180px] shrink-0">
                <WorkChip videoId={g.id} work={null} guess={g.guess} matchedBy={g.by} />
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'learned' && (
        <div className="card-surface overflow-hidden rounded-[18px]">
          {data.learned.length === 0 && (
            <p className="p-5 text-center text-[13px] font-semibold text-muted-foreground">아직 배운 별칭이 없습니다 (6시간마다 같이 붙는 해시태그를 보고 배웁니다)</p>
          )}
          {data.learned.map((l) => (
            <AliasRow key={l.alias} alias={l.alias} right={<Chip>{l.work ?? '–'}</Chip>} action="막기" onAction={() => blockAliasAction(l.alias).then(load)} />
          ))}
        </div>
      )}

      {tab === 'blocked' && (
        <div className="card-surface overflow-hidden rounded-[18px]">
          {data.blocked.length === 0 && <p className="p-5 text-center text-[13px] font-semibold text-muted-foreground">막은 별칭이 없습니다</p>}
          {data.blocked.map((b) => (
            <AliasRow
              key={b.alias}
              alias={b.alias}
              right={<span className="text-[11.5px] font-semibold text-[color:var(--text-faint)]">{b.reason ?? ''}{b.work ? ` · 원래 ${b.work}` : ''}</span>}
              action="풀기"
              onAction={() => unblockAliasAction(b.alias).then(load)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function AliasRow({ alias, right, action, onAction }: { alias: string; right: React.ReactNode; action: string; onAction: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-3 border-b px-4 py-2 last:border-0" style={{ borderColor: 'var(--chip)' }}>
      <span className="min-w-0 flex-1 truncate text-[13px] font-bold">#{alias}</span>
      <span className="min-w-0 truncate">{right}</span>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onAction().catch(() => {});
          setBusy(false);
        }}
        className="h-7 shrink-0 rounded-lg px-2.5 text-[12px] font-bold disabled:opacity-40"
        style={{ background: 'var(--chip)' }}
      >
        {action}
      </button>
    </div>
  );
}
