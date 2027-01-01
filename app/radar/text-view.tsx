'use client';

import { useMemo, useState } from 'react';
import { ago, nf, Pill, short } from '@/app/trends/ui';
import type { RadarText, TextHot, TextWork } from '@/lib/radar/webText';

const TABS = [
  ['hot', '터진 영상'],
  ['rising', '뜨는 작품'],
  ['honey', '꿀통'],
  ['crowded', '포화'],
  ['golden', '황금키워드'],
] as const;
type Tab = (typeof TABS)[number][0];
const HOT = [
  ['shorts:6', '쇼츠 6시간'],
  ['shorts:24', '쇼츠 24시간'],
  ['shorts:48', '쇼츠 48시간'],
  ['long:24', '롱폼 24시간'],
  ['long:48', '롱폼 48시간'],
] as const;
const NOTE: Record<Tab, string> = {
  hot: '고른 시간 동안 조회수가 가장 빨리 늘어난 영상입니다.',
  rising: '최근 3일 쇼츠가 갑자기 뜬 작품입니다.',
  honey: '뜨는 작품 출연진의 다른 작품 중, 조회 30만이 넘는데 다루는 채널이 2곳 이하인 작품입니다.',
  crowded: '이미 여러 채널이 다루고 있는 작품입니다.',
  golden: '네이버에서 찾는 사람은 많은데 쇼츠는 적은 이름입니다. 위에 있을수록 빈자리가 큽니다.',
};

/** 웹용 꿀통레이더 — 글자만. 자료는 PC 레이더가 매시간 보내 둔 것 */
export function RadarTextView({ data }: { data: RadarText }) {
  const [tab, setTab] = useState<Tab>('hot');
  const [win, setWin] = useState<(typeof HOT)[number][0]>('shorts:6');
  const [q, setQ] = useState('');
  const word = q.trim().toLowerCase();
  const has = (...xs: (string | null)[]) => !word || xs.some((x) => x?.toLowerCase().includes(word));
  const count = { hot: data.hot[win].length, rising: data.rising.length, honey: data.honey.length, crowded: data.crowded.length, golden: data.golden.length };
  const works = useMemo(() => ({ rising: data.rising, honey: data.honey, crowded: data.crowded }), [data]);

  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[20px] font-extrabold tracking-tight">꿀통레이더</h1>
        <p className="text-[12.5px] text-muted-foreground">
          감시 채널 {nf.format(data.channels)}개 · {ago(data.at)} 수집
        </p>
      </div>
      <div className="mt-3 flex gap-1 overflow-x-auto">
        {TABS.map(([k, t]) => (
          <Pill key={k} active={tab === k} onClick={() => setTab(k)}>
            {t} <span className="text-[11.5px] opacity-70">{count[k]}</span>
          </Pill>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {tab === 'hot' && (
          <div className="flex gap-1 overflow-x-auto">
            {HOT.map(([k, t]) => (
              <Pill key={k} strong active={win === k} onClick={() => setWin(k)}>
                {t}
              </Pill>
            ))}
          </div>
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="제목·작품·채널 찾기"
          aria-label="제목·작품·채널 찾기"
          className="h-8 w-[180px] rounded-[10px] border px-2.5 text-[13px] sm:ml-auto"
          style={{ background: 'var(--surface-input)', borderColor: 'var(--line)' }}
        />
      </div>
      <p className="mt-3 text-[12.5px] text-muted-foreground">{NOTE[tab]}</p>

      <ol className="mt-2">
        {tab === 'hot' && data.hot[win].filter((v) => has(v.t, v.c, v.w, v.f)).map((v, k) => <Hot key={v.id} v={v} n={k + 1} />)}
        {tab !== 'hot' && tab !== 'golden' && works[tab].filter((w) => has(w.t, w.cast, w.tag, w.vt)).map((w, k) => <Work key={`${w.t}${w.y}${k}`} w={w} n={k + 1} tab={tab} />)}
        {tab === 'golden' &&
          data.golden
            .filter((g) => has(g.k))
            .map((g, k) => (
              <Row key={`${g.kind}${g.k}`} n={k + 1} right={<b>{g.v == null ? '-' : `월 ${short(g.v)} 검색`}</b>}>
                <b>{g.k}</b> <small>{g.kind === 'work' ? '작품' : '인물'}</small>
                <small className="block">
                  최근 7일 쇼츠 {nf.format(g.n)}개 · 채널 {nf.format(g.ch)}곳
                </small>
              </Row>
            ))}
      </ol>
    </div>
  );
}

function Row({ n, children, right }: { n: number; children: React.ReactNode; right: React.ReactNode }) {
  return (
    <li className="flex gap-3 border-t py-2.5 text-[13.5px] [&_small]:text-[12px] [&_small]:text-muted-foreground" style={{ borderColor: 'var(--line)' }}>
      <span className="w-6 shrink-0 text-right text-[12.5px] tabular-nums text-muted-foreground">{n}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
      <span className="shrink-0 text-right tabular-nums">{right}</span>
    </li>
  );
}

const link = (id: string) => `https://www.youtube.com/watch?v=${id}`;

function Hot({ v, n }: { v: TextHot; n: number }) {
  return (
    <Row
      n={n}
      right={
        <>
          <b>+{v.g == null ? '-' : short(v.g)}</b>
          <small className="block">시간당 {v.h == null ? '-' : short(v.h)}</small>
        </>
      }
    >
      <a href={link(v.id)} target="_blank" rel="noreferrer" className="font-bold hover:underline">
        {v.t}
      </a>
      <small className="block">
        {[v.c, v.w ? `「${v.w}」` : null, `조회 ${short(v.v)}`, v.x ? `평소의 ${v.x}배` : null, ago(v.p), v.f].filter(Boolean).join(' · ')}
      </small>
    </Row>
  );
}

function Work({ w, n, tab }: { w: TextWork; n: number; tab: 'rising' | 'honey' | 'crowded' }) {
  return (
    <Row
      n={n}
      right={
        <>
          <b>{w.mx != null ? `최고 ${short(w.mx)}` : w.avg != null ? `평균 ${short(w.avg)}` : '-'}</b>
          <small className="block">
            채널 {nf.format(w.ch)}곳{w.n != null && ` · ${nf.format(w.n)}편`}
          </small>
        </>
      }
    >
      <b>{w.t}</b> <small>{[w.y, w.k, w.tag, w.air ? '방영 중' : null].filter(Boolean).join(' · ')}</small>
      {w.e && (
        <span className="ml-1.5 rounded-md px-1.5 py-0.5 text-[12px] font-bold" style={{ background: 'var(--chip)' }}>
          {w.e}
        </span>
      )}
      {(w.why || w.tr != null) && <small className="block">{[w.why, w.tr != null ? `평균 조회 ${w.tr >= 0 ? '+' : ''}${w.tr}%` : null].filter(Boolean).join(' · ')}</small>}
      {w.cast && <small className="block">{tab === 'honey' ? `이어지는 출연자: ${w.cast}` : `출연: ${w.cast}`}</small>}
      {w.id && (
        <small className="block">
          <a href={link(w.id)} target="_blank" rel="noreferrer" className="underline">
            {w.vt}
          </a>
        </small>
      )}
    </Row>
  );
}
