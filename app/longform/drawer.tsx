'use client';

import { useEffect, useRef, useState } from 'react';
import { nf } from '@/app/trends/ui';
import { AI_LABEL, type LfChannel, type LfDetail, type LfSettings, type LfVideo } from '@/lib/longform/types';
import { Avatar, Card, Chip, clock, countries, dayOf, diff, Info, md, mdLong, num, since, streak, Tabs, Thumb, times } from './parts';

type Row = LfDetail['v'][number];
const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** 채널 상세 — 오른쪽에서 열리는 판 */
export function Drawer({ id, c, video, settings, onClose }: { id: string; c: LfChannel; video: LfVideo | null; settings: LfSettings; onClose: () => void }) {
  const [d, setD] = useState<LfDetail | null | undefined>(undefined);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    setD(undefined);
    fetch(`/api/longform?channel=${id}`)
      .then((r) => r.json())
      .then((j) => live && setD(j.data ?? null))
      .catch(() => live && setD(null));
    return () => {
      live = false;
    };
  }, [id]);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = '';
      back?.focus?.();
    };
  }, [onClose]);

  const rows = d?.v ?? [];
  const mult = (r: Row) => (c.m ? r[4] / c.m : 0);
  const best = rows.length ? rows.reduce((a, b) => (b[4] > a[4] ? b : a)) : null;
  const up = rows.filter((r) => mult(r) >= settings.mult).length;
  const grow = diff(c);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="채널 상세" onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-[600px] overflow-y-auto" style={{ background: 'var(--panel)' }}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b px-4 py-3" style={{ background: 'var(--panel)', borderColor: 'var(--line)' }}>
          <h2 className="text-[16px] font-extrabold">채널 상세</h2>
          <button ref={close} onClick={onClose} aria-label="닫기" className="grid h-9 w-9 place-items-center rounded-lg text-[20px] text-muted-foreground hover:text-foreground">
            ×
          </button>
        </div>
        <div className="space-y-6 p-4">
          <div className="flex items-start gap-3">
            <Avatar src={c.t} size={56} />
            <div className="min-w-0 flex-1">
              <h3 className="text-[18px] font-extrabold leading-tight">{c.n}</h3>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{[c.h, countries(c.r), '롱폼'].filter(Boolean).join(' · ')}</p>
              <p className="mt-2 flex flex-wrap gap-1">
                {c.fl ? <Chip>페이스리스</Chip> : null}
                {c.fit ? <Chip strong>적합 채널</Chip> : null}
                {c.sm ? <Chip strong>가내수공업</Chip> : null}
                {c.tp.map((x) => (
                  <Chip key={x}>{x}</Chip>
                ))}
              </p>
            </div>
            <a href={`https://www.youtube.com/channel/${id}`} target="_blank" rel="noreferrer" className="shrink-0 rounded-[10px] border px-3 py-1.5 text-[13px] font-bold" style={{ borderColor: 'var(--line)' }}>
              유튜브 ↗
            </a>
          </div>

          {video && (
            <a href={yt(video.i)} target="_blank" rel="noreferrer" className="flex gap-3 rounded-xl p-2.5" style={{ background: 'color-mix(in srgb, var(--accent-solid) 12%, transparent)' }}>
              <Thumb id={video.i} sec={video.d} className="w-[120px]" />
              <span className="min-w-0 text-[12.5px]">
                <b>선택한 영상 · 평균 대비 {times(video.x)}</b>
                <b className="mt-0.5 line-clamp-2 text-[13.5px]">{video.t}</b>
                <span className="mt-0.5 block text-muted-foreground">{streak(video)}</span>
                <span className="block text-muted-foreground">
                  조회수 {nf.format(video.v)}회 · 시간당 {nf.format(Math.round(video.h))}회{video.h24 != null && ` · 최근 하루 시간당 ${nf.format(Math.round(video.h24))}회`}
                </span>
              </span>
            </a>
          )}

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border sm:grid-cols-4" style={{ background: 'var(--line)', borderColor: 'var(--line)' }}>
            <Stat label="구독자" value={c.s == null ? '비공개' : `${num(c.s)}명`} sub={grow != null && c.pd ? `${mdLong(c.pd)} 대비 ${grow >= 0 ? '+' : ''}${nf.format(grow)}명` : '오늘 첫 기록'} />
            <Stat label="평소 조회수" value={`${num(c.m)}회`} sub={`최근 ${d?.bn ?? '-'}개 중간값`} />
            {c.o != null ? (
              <Stat label="구독자 대비 조회수" value={times(c.o)} sub={`인기 영상 5개 중간값 ${num(c.pm)}회`} />
            ) : (
              <Stat label="구독자 대비 조회수" value={times(c.x)} sub="평균 조회수 ÷ 구독자" />
            )}
            <Stat label="운영 기간" value={d?.created ? `${nf.format(Math.floor((Date.now() / 1000 - d.created) / 86400))}일` : '-'} sub={d ? `영상 ${nf.format(d.nv ?? 0)}개 · 누적 ${num(d.views)}회` : ''} />
          </div>

          {d === undefined && <p className="py-8 text-center text-[13px] text-muted-foreground">채널 기록을 불러오는 중</p>}
          {d === null && <p className="rounded-xl p-3 text-[13px] text-muted-foreground" style={{ background: 'var(--subtle)' }}>이 채널의 영상별 기록은 저장되어 있지 않습니다.</p>}
          {d && (
            <>
              <Recent rows={rows} mult={mult} line={settings.mult} />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <Mini label="급상승 영상" value={`${up}/${rows.length}개`} />
                <Mini label="최고 상승률" value={best ? times(mult(best)) : '-'} />
                <Mini label="업로드 빈도" value={d.week ? `주 ${d.week}개` : '-'} />
                <Mini label="평균 길이" value={d.len ? clock(d.len) : '-'} />
                <Mini label="반응률" value={`${d.eng}%`} />
              </div>
              {best && (
                <div>
                  <H>최고 기록 영상</H>
                  <a href={yt(best[0])} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border p-2.5" style={{ borderColor: 'var(--line)' }}>
                    <Thumb id={best[0]} sec={best[3]} className="w-[112px]" />
                    <span className="min-w-0 flex-1">
                      <b className="line-clamp-2 text-[13.5px]">{best[1]}</b>
                      <span className="text-[12px] text-muted-foreground">
                        {mdLong(dayOf(best[2]))} 업로드 · 조회수 {num(best[4])}회
                      </span>
                    </span>
                    <b className="shrink-0 text-[17px] tabular-nums">{times(mult(best))}</b>
                  </a>
                </div>
              )}
              {d.kw.length > 0 && (
                <div>
                  <H>자주 쓰는 키워드</H>
                  <p className="flex flex-wrap gap-1.5">
                    {d.kw.map(([w, n]) => (
                      <Chip key={w}>
                        {w} <span className="opacity-70">{n}</span>
                      </Chip>
                    ))}
                  </p>
                </div>
              )}
              <div>
                <H>채널 분석</H>
                {c.j ? (
                  <>
                    <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                      <Mini label="페이스리스" value={c.fl ? '페이스리스' : '얼굴 나옴'} />
                      <Mini label="벤치마킹" value={c.fit ? '적합' : '부적합'} />
                      <Mini label="AI 제작" value={AI_LABEL[c.ai ?? 'unclear']} />
                      <Mini label="제작 방식" value={c.f.join(' · ')} />
                    </dl>
                    {(['페이스리스 판정 근거', 'AI 제작 판정 근거', '벤치마킹 판정 근거'] as const).map((t, k) =>
                      d.why[k] ? (
                        <p key={t} className="mt-2 rounded-xl p-3 text-[13px] leading-relaxed" style={{ background: 'var(--subtle)' }}>
                          <b className="block text-[12px] text-muted-foreground">{t}</b>
                          {d.why[k]}
                        </p>
                      ) : null
                    )}
                    {d.ja && (
                      <p className="mt-2 text-[12px] text-muted-foreground">
                        {dayOf(d.ja)} 분석 · {dayOf(d.ja + 180 * 86400)} 재분석 예정 · Claude가 최근 영상 4개의 장면을 보고 판단
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] text-muted-foreground">아직 분석하지 않은 채널입니다. 구독자보다 조회수가 훨씬 많은 채널부터 분석합니다.</p>
                )}
              </div>
              <History hist={d.hist} />
              {d.desc && (
                <div>
                  <H>채널 소개</H>
                  <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-muted-foreground">{d.desc}</p>
                </div>
              )}
              <div>
                <H>
                  최근 영상 <span className="text-[13px] font-medium text-muted-foreground">{rows.length}개</span>
                </H>
                <ul>
                  {rows.map((r) => (
                    <li key={r[0]} className="border-t" style={{ borderColor: 'var(--line)' }}>
                      <a href={yt(r[0])} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2">
                        <Thumb id={r[0]} sec={r[3]} className="w-[88px]" />
                        <span className="min-w-0 flex-1">
                          <b className="line-clamp-2 text-[13px]">{r[1]}</b>
                          <span className="text-[12px] text-muted-foreground">
                            {mdLong(dayOf(r[2]))} · {since(r[2])} · 조회수 {num(r[4])}회 · 시간당 {num(r[4] / Math.max(1, (Date.now() / 1000 - r[2]) / 3600))}회
                          </span>
                        </span>
                        <Chip strong={mult(r) >= settings.mult}>{times(mult(r))}</Chip>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h4 className="mb-2 text-[15px] font-extrabold">{children}</h4>;
const Stat = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="p-3" style={{ background: 'var(--panel)' }}>
    <p className="text-[12px] text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-[18px] font-extrabold">{value}</p>
    <p className="text-[11.5px] text-muted-foreground">{sub}</p>
  </div>
);
const Mini = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl p-2.5" style={{ background: 'var(--subtle)' }}>
    <p className="text-[11.5px] text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-[14px] font-extrabold">{value}</p>
  </div>
);

/** 최근 영상 30개 막대 — 한 편이 수천 배여도 나머지가 보이게 큰 값은 눌러서 그린다 */
function Recent({ rows, mult, line }: { rows: Row[]; mult: (r: Row) => number; line: number }) {
  const [by, setBy] = useState<'x' | 'v'>('x');
  const [at, setAt] = useState<number | null>(null);
  const list = rows.slice(0, 30).reverse();
  if (!list.length) return null;
  const val = (r: Row) => (by === 'x' ? mult(r) : r[4]);
  const f = (v: number) => (by === 'x' ? Math.log10(1 + v) : Math.sqrt(v));
  const top = Math.max(f(by === 'x' ? line * 1.6 : 1), ...list.map((r) => f(val(r))));
  const H0 = 130;
  const cur = at != null ? list[at] : null;
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <h4 className="text-[15px] font-extrabold">최근 영상 성과</h4>
          <Info>최근 {list.length}개를 올린 순서대로 그렸습니다. 진한 막대가 평소의 {line}배를 넘은 영상입니다. 값 차이가 커서 큰 막대는 눌러 그렸으니 정확한 값은 막대를 눌러 보세요.</Info>
        </span>
        <Tabs value={by} onChange={setBy} items={[['x', '평균 대비 상승률'], ['v', '조회수']]} />
      </div>
      <div className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
        <p className="mb-2 line-clamp-1 min-h-[18px] text-[12px] text-muted-foreground">
          {cur ? (
            <>
              <b className="text-foreground">{by === 'x' ? times(mult(cur)) : `${num(cur[4])}회`}</b> · {md(dayOf(cur[2]))} · {cur[1]}
            </>
          ) : (
            '막대에 올리거나 누르면 영상 이름이 나옵니다'
          )}
        </p>
        <div className="relative flex items-end gap-[2px]" style={{ height: H0 }} onPointerLeave={() => setAt(null)}>
          {by === 'x' && (
            <span className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: (f(line) / top) * H0, borderColor: 'var(--text-tertiary)' }}>
              <span className="absolute -top-[17px] right-0 text-[11px] font-bold text-muted-foreground">평균 대비 {line}배</span>
            </span>
          )}
          {list.map((r, k) => (
            <button key={r[0]} aria-label={`${r[1]} ${times(mult(r))}`} onPointerEnter={() => setAt(k)} onFocus={() => setAt(k)} onClick={() => setAt(k)} className="flex h-full flex-1 items-end">
              <span
                className="block w-full rounded-t-[4px]"
                style={{ height: Math.max(3, (f(val(r)) / top) * H0), background: mult(r) >= line ? 'var(--accent-solid)' : 'var(--border-dashed)', outline: at === k ? '2px solid var(--text-secondary)' : undefined }}
              />
            </button>
          ))}
        </div>
        <p className="mt-1 flex justify-between text-[11px] text-muted-foreground">
          <span>{md(dayOf(list[0][2]))}</span>
          <span>{md(dayOf(list[list.length - 1][2]))}</span>
        </p>
      </div>
    </div>
  );
}

/** 구독자·누적 조회수 날짜별 */
function History({ hist }: { hist: LfDetail['hist'] }) {
  const [by, setBy] = useState<'s' | 'v'>('s');
  const [at, setAt] = useState<number | null>(null);
  const pts = hist.map((h) => [h[0], by === 's' ? h[1] : h[2]] as const).filter((p): p is readonly [string, number] => p[1] != null);
  const W = 540;
  const H0 = 130;
  const lo = Math.min(...pts.map((p) => p[1]));
  const hi = Math.max(...pts.map((p) => p[1]));
  const x = (k: number) => (pts.length < 2 ? W / 2 : 8 + (k / (pts.length - 1)) * (W - 16));
  const y = (v: number) => (hi === lo ? H0 / 2 : 12 + (1 - (v - lo) / (hi - lo)) * (H0 - 24));
  const cur = pts[at ?? pts.length - 1];
  return (
    <div>
      <div className="mb-1 flex items-end justify-between">
        <h4 className="text-[15px] font-extrabold">날짜별 변화</h4>
        <Tabs value={by} onChange={setBy} items={[['s', '구독자 수'], ['v', '누적 조회수']]} />
      </div>
      {pts.length < 2 ? (
        <p className="rounded-xl p-3 text-[13px] text-muted-foreground" style={{ background: 'var(--subtle)' }}>
          {pts.length ? `${mdLong(pts[0][0])} ${nf.format(pts[0][1])}. ` : ''}내일부터 하루씩 쌓이면 그래프로 보입니다.
        </p>
      ) : (
        <div className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
          <p className="text-[12px] text-muted-foreground">
            {mdLong(cur[0])} <b className="text-[14px] text-foreground">{nf.format(cur[1])}</b>
          </p>
          <svg
            viewBox={`0 0 ${W} ${H0}`}
            className="mt-1 w-full touch-pan-y"
            role="img"
            aria-label={`${mdLong(pts[0][0])} ${nf.format(pts[0][1])}에서 ${mdLong(pts[pts.length - 1][0])} ${nf.format(pts[pts.length - 1][1])}`}
            onPointerMove={(e) => {
              const b = e.currentTarget.getBoundingClientRect();
              setAt(Math.max(0, Math.min(pts.length - 1, Math.round(((e.clientX - b.left) / b.width) * (pts.length - 1)))));
            }}
            onPointerLeave={() => setAt(null)}
          >
            <line x1="0" x2={W} y1={H0 - 1} y2={H0 - 1} stroke="var(--line)" />
            <polyline fill="none" stroke="var(--accent-solid)" strokeWidth="2" strokeLinejoin="round" points={pts.map((p, k) => `${x(k)},${y(p[1])}`).join(' ')} />
            {at != null && <line x1={x(at)} x2={x(at)} y1="0" y2={H0} stroke="var(--border-hover)" />}
            <circle cx={x(at ?? pts.length - 1)} cy={y(cur[1])} r="5" fill="var(--accent-solid)" stroke="var(--panel)" strokeWidth="2" />
          </svg>
          <p className="flex justify-between text-[11px] text-muted-foreground">
            <span>{md(pts[0][0])}</span>
            <span>{md(pts[pts.length - 1][0])}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** 급상승 기준 — PC 에서는 고칠 수 있고, 웹에서는 보기만 */
export function Rules({ s, editable, onClose, onSaved }: { s: LfSettings; editable: boolean; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(s).map(([k, x]) => [k, String(x)])));
  const [state, setState] = useState<'idle' | 'busy' | 'bad'>('idle');
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && state !== 'busy' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose, state]);
  const save = async () => {
    setState('busy');
    const r = await fetch('/api/longform', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }).catch(() => null);
    if (r?.ok) onSaved();
    else setState('bad');
  };
  const group = (title: string, note: string, rows: [string, string, string][]) => (
    <fieldset className="mt-4">
      <legend className="text-[14px] font-extrabold">{title}</legend>
      <p className="mb-2 text-[12.5px] text-muted-foreground">{note}</p>
      {rows.map(([k, label, unit]) => (
        <label key={k} className="flex items-center justify-between gap-3 border-t py-2 text-[13px]" style={{ borderColor: 'var(--line)' }}>
          <span>{label}</span>
          {editable ? (
            <span className="flex items-center gap-1.5">
              <input
                type="number"
                inputMode="decimal"
                value={v[k]}
                onChange={(e) => setV({ ...v, [k]: e.target.value })}
                className="h-9 w-24 rounded-[10px] border px-2 text-right text-[13px] font-bold"
                style={{ background: 'var(--surface-input)', borderColor: 'var(--line)' }}
              />
              <span className="w-8 text-muted-foreground">{unit}</span>
            </span>
          ) : (
            <b>
              {nf.format(Number(v[k]))} {unit}
            </b>
          )}
        </label>
      ))}
    </fieldset>
  );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/50 p-3" onClick={() => state !== 'busy' && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="급상승 기준" className="w-full max-w-[480px]" onClick={(e) => e.stopPropagation()}>
        <Card>
          <h2 className="text-[17px] font-extrabold">급상승 기준</h2>
          {group('급상승 영상', '채널의 평소 조회수보다 몇 배 나왔는지 봅니다. 평소 조회수는 올린 지 3일 지난 최근 롱폼 30개의 중간값입니다.', [
            ['mult', '평소보다 몇 배 이상', '배'],
            ['min_views', '최소 조회수', '회'],
            ['max_age', '올린 지 며칠 이내', '일'],
            ['min_base', '채널 평소 조회수 최소', '회'],
            ['likes_per_1000', '조회 1,000회당 좋아요 최소 (광고로 올린 조회 거르기)', '개'],
            ['min_sec', '영상 길이 최소', '초'],
          ])}
          {group('가내수공업 채널', '얼굴·촬영 없이 편집으로 만드는 채널 중, 가장 인기 있는 영상 5개의 중간값이 구독자보다 훨씬 많은 채널입니다.', [
            ['ch_ratio', '인기 영상 중간값이 구독자의 몇 배 이상', '배'],
            ['ch_min', '인기 영상 중간값 최소', '회'],
            ['ch_active', '마지막 롱폼이 며칠 이내', '일'],
          ])}
          {editable ? (
            <p className="mt-3 text-[12.5px] text-muted-foreground">저장하면 오늘 결과를 바로 다시 계산합니다. 1~2분 걸립니다.</p>
          ) : (
            <p className="mt-3 text-[12.5px] text-muted-foreground">기준은 PC 화면(127.0.0.1:3100/longform)에서 바꿀 수 있습니다.</p>
          )}
          {state === 'bad' && <p className="mt-2 text-[13px] font-bold" style={{ color: 'var(--red)' }}>저장하지 못했습니다. 값을 확인하고 다시 눌러 주세요.</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button onClick={onClose} disabled={state === 'busy'} className="h-10 rounded-[10px] px-4 text-[13.5px] font-bold" style={{ background: 'var(--chip)' }}>
              닫기
            </button>
            {editable && (
              <button onClick={save} disabled={state === 'busy'} className="h-10 rounded-[10px] px-4 text-[13.5px] font-bold text-brand-foreground disabled:opacity-60" style={{ background: 'var(--accent-solid)' }}>
                {state === 'busy' ? '다시 계산하는 중' : '저장'}
              </button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
