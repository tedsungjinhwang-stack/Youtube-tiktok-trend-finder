'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Remix, RemixPlan } from '@/lib/radar/remix';
import { CopyTitle } from './insight';
import { runJob, sinceStart, waitForJob, type JobState } from './job';
import { Chip, ago } from './parts';

/**
 * 다르게 만들기 — 터진 영상 카드의 버튼. 누르면 창이 뜨고, 저장된 기획이 있으면 바로 보여 준다.
 * 없으면 한 번 더 눌러야 만든다 (Claude 비용이 드니 창을 연 것만으로는 부르지 않는다).
 */
export function RemixButton({ videoId, title }: { videoId: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-[10px] py-1.5 text-[12px] font-bold hover:text-brand"
        style={{ background: 'var(--chip)' }}
        title="같은 소재로 남들과 다른 기획 3개 — 첫 장면 · 결말 · 필요한 자료까지"
      >
        다르게 만들기
      </button>
      {open && <RemixDialog videoId={videoId} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function RemixDialog({ videoId, title, onClose }: { videoId: string; title: string; onClose: () => void }) {
  const url = `/api/radar/remix?id=${videoId}`;
  const [remix, setRemix] = useState<Remix | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [hasKey, setHasKey] = useState(true);
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  const panel = useRef<HTMLDivElement>(null);

  const follow = async (p: Promise<Remix>) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await p;
      if (alive.current) setRemix(r);
    } catch (e) {
      if (alive.current && (e as Error).message !== 'cancelled') setErr((e as Error).message);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const pick = (d: { remix?: Remix | null }) => d.remix ?? null;

  useEffect(() => {
    alive.current = true;
    fetch(url, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { ok: boolean; error?: string; remix?: Remix | null; hasKey?: boolean; job?: JobState | null }) => {
        if (!alive.current) return;
        if (!d.ok) throw new Error(d.error ?? '불러오지 못했습니다');
        setRemix(d.remix ?? null);
        setHasKey(d.hasKey !== false);
        // 창을 닫았다 다시 열어도 만들던 건 이어서 기다린다
        if (d.job?.status === 'running') {
          setStartedAt(Date.now() - sinceStart(d.job) * 1000);
          follow(waitForJob(url, pick, () => alive.current));
        }
      })
      .catch((e) => alive.current && setErr((e as Error).message))
      .finally(() => alive.current && setLoaded(true));
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    // 뒤 화면이 같이 굴러가지 않게
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      alive.current = false;
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 창을 열 때 한 번
  }, []);

  useEffect(() => {
    if (!busy) return;
    const tick = () => setElapsed(Math.max(0, Math.round((Date.now() - (startedAt || Date.now())) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [busy, startedAt]);

  const run = () => {
    setStartedAt(Date.now());
    follow(runJob(url, pick, () => alive.current));
  };

  return createPortal(
    // body 에 그려도 React 이벤트는 카드로 올라간다 — 막는다
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" onClick={(e) => e.stopPropagation()}>
      <button aria-label="닫기" tabIndex={-1} className="absolute inset-0 cursor-default bg-black/55" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="다르게 만들기"
        tabIndex={-1}
        className="card-surface relative flex max-h-[88vh] w-full max-w-[720px] flex-col overflow-hidden rounded-t-[22px] outline-none sm:rounded-[22px]"
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-4" style={{ borderBottom: '1px solid var(--hairline)' }}>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-extrabold tracking-[-0.02em]">다르게 만들기</h2>
            <p className="mt-0.5 line-clamp-2 text-[12.5px] font-semibold text-muted-foreground">{title}</p>
          </div>
          <button onClick={onClose} className="h-8 shrink-0 rounded-[10px] px-3 text-[12.5px] font-bold" style={{ background: 'var(--chip)' }}>
            닫기
          </button>
        </div>
        <div className="space-y-3 overflow-y-auto px-5 py-4">
          {err && (
            <p role="alert" className="text-[13px] font-semibold" style={{ color: 'var(--red)' }}>
              {err}
            </p>
          )}
          {!remix && !loaded && <p className="py-6 text-center text-[13px] font-semibold text-muted-foreground">불러오는 중…</p>}
          {!remix && loaded && (
            <div className="space-y-3 py-3 text-center">
              <p className="text-[13.5px] font-semibold leading-relaxed text-muted-foreground">
                이 영상의 제목 · 썸네일 · 댓글과 같은 작품으로 이미 나온 쇼츠를 보고,
                <br className="hidden sm:block" /> 비교 · 시선 바꾸기 · 모으기 같은 서로 다른 방법으로 새 기획 3개를 냅니다.
              </p>
              {!hasKey && (
                <p className="text-[13px] font-semibold" style={{ color: 'var(--red)' }}>
                  Claude API 키가 없습니다 (설정 → API 키)
                </p>
              )}
              <button onClick={run} disabled={busy || !hasKey} className="h-10 rounded-xl bg-brand px-5 text-[13.5px] font-bold text-brand-foreground disabled:opacity-50">
                {busy ? `기획하는 중… ${elapsed}초` : '새 기획 3개 받기'}
              </button>
              <p className="text-[12px] font-semibold text-[color:var(--text-faint)]">
                {busy ? '창을 닫아도 계속 만듭니다 — 다시 열면 이어서 보입니다' : '받을 때마다 Claude 비용이 듭니다 (어림 100~200원). 한 번 받은 기획은 저장돼 다시 볼 때는 무료'}
              </p>
            </div>
          )}
          {remix && (
            <>
              {(remix.core || remix.worn) && (
                <div className="space-y-1 rounded-[14px] px-4 py-3 text-[13px] font-semibold leading-relaxed" style={{ background: 'var(--chip)' }}>
                  {remix.core && (
                    <p>
                      <span className="font-extrabold">가져올 것</span> {remix.core}
                    </p>
                  )}
                  {remix.worn && (
                    <p className="text-muted-foreground">
                      <span className="font-extrabold">이미 흔한 각도</span> {remix.worn}
                    </p>
                  )}
                </div>
              )}
              {remix.plans.map((p, i) => (
                <PlanCard key={p.name + i} p={p} n={i + 1} />
              ))}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] font-semibold text-[color:var(--text-faint)]">
                <span className="min-w-0 flex-1">
                  {ago(remix.generatedAt)} 기획 · 약 {remix.costKrw.toLocaleString()}원 · AI 는 영상을 직접 보지 못합니다 — 장면은 원본에서 확인하세요
                </span>
                <button onClick={run} disabled={busy || !hasKey} className="h-8 rounded-[10px] px-3 text-[12.5px] font-bold text-foreground disabled:opacity-50" style={{ background: 'var(--chip)' }}>
                  {busy ? `기획하는 중… ${elapsed}초` : '다른 기획 받기'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] gap-2">
      <dt className="font-extrabold text-[color:var(--text-faint)]">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PlanCard({ p, n }: { p: RemixPlan; n: number }) {
  return (
    <section className="rounded-[16px] border p-4" style={{ borderColor: 'var(--chip)' }}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="num text-[15px] font-extrabold">{n}.</span>
        <h3 className="text-[15px] font-extrabold">{p.name}</h3>
        {p.method && <Chip tone="brand">{p.method}</Chip>}
      </div>
      {p.question && <p className="mt-1.5 text-[13.5px] font-bold leading-relaxed">“{p.question}”</p>}
      <dl className="mt-2 space-y-1.5 text-[12.5px] font-semibold leading-relaxed">
        {p.difference && <Row label="다른 점">{p.difference}</Row>}
        {p.firstScene && <Row label="첫 장면">{p.firstScene}</Row>}
        {p.ending && <Row label="결말">{p.ending}</Row>}
        {p.reveal && <Row label="결과 공개">{p.reveal}</Row>}
        {p.materials.length > 0 && (
          <Row label="필요 자료">
            <ul className="list-disc space-y-0.5 pl-4">
              {p.materials.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </Row>
        )}
      </dl>
      {p.titles.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {p.titles.map((t) => (
            <CopyTitle key={t} text={t} />
          ))}
        </div>
      )}
      {p.caution && (
        <p className="mt-2 text-[12px] font-semibold" style={{ color: 'var(--amber)' }}>
          주의 — {p.caution}
        </p>
      )}
    </section>
  );
}
