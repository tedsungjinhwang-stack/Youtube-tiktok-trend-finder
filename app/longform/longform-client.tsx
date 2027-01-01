'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ago, nf } from '@/app/trends/ui';
import { AI_LABEL, COUNTRY_LABEL, FORMATS, TOPICS, type Country, type LfChannel, type LfDay, type LfIndex, type LfStat, type LfVideo } from '@/lib/longform/types';
import { Avatar, Bars, Card, Chip, countries, dayOf, diff, Info, makeText, md, mdLong, num, Select, since, streak, Tabs, Thumb, times } from './parts';
import { Drawer, Rules } from './drawer';

type Filter = { country: Country; fit: boolean; format: string; ai: string; topic: string; subs: number; mult: number; days: number };
const NONE: Filter = { country: 'ALL', fit: false, format: '', ai: '', topic: '', subs: 0, mult: 0, days: 30 };
type Open = { id: string; video: LfVideo | null } | null;
type View = 'board' | 'channels';

export function LongformClient({ onPc }: { onPc: boolean }) {
  const [view, setView] = useState<View>('board');
  const [index, setIndex] = useState<LfIndex | null>(null);
  const [data, setData] = useState<LfDay | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState<Filter>(NONE);
  const [open, setOpen] = useState<Open>(null);
  const [rules, setRules] = useState(false);
  const wanted = useRef('');

  const load = useCallback(async (day: string, fresh = false) => {
    wanted.current = day;
    setBusy(true);
    setErr('');
    try {
      const r = await fetch(`/api/longform${day ? `?day=${day}` : ''}`, fresh ? { cache: 'reload' } : undefined);
      const j = await r.json();
      if (wanted.current !== day) return;
      if (!j.success) throw new Error(j.error?.code);
      setIndex(j.data.index);
      setData(j.data.data);
    } catch (e) {
      if (wanted.current === day) setErr((e as Error).message === 'NOT_READY' ? 'PC에서 첫 수집이 아직 끝나지 않았습니다. 끝나면 여기에 나옵니다.' : '자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.');
    } finally {
      if (wanted.current === day) setBusy(false);
    }
  }, []);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('view') === 'channels') setView('channels');
    void load('');
  }, [load]);
  const go = (v: View) => {
    setView(v);
    window.history.replaceState(null, '', v === 'channels' ? '?view=channels' : window.location.pathname);
    window.scrollTo({ top: 0 });
  };
  const close = useCallback(() => setOpen(null), []);
  const closeRules = useCallback(() => setRules(false), []);

  const okChannel = useCallback(
    (c: LfChannel | undefined) =>
      !!c &&
      (f.country === 'ALL' || c.r.includes(f.country)) &&
      (!f.fit || !!c.fit) &&
      (!f.format || c.f.includes(f.format)) &&
      (!f.ai || (f.ai === 'none' ? !c.j : c.ai === f.ai)) &&
      (!f.topic || c.tp.includes(f.topic)) &&
      (!f.subs || (c.s != null && c.s < f.subs)),
    [f]
  );
  const videos = useMemo(() => {
    if (!data) return [];
    const from = new Date(data.at).getTime() / 1000 - f.days * 86400;
    return data.videos.filter((v) => v.x >= f.mult && v.p >= from && okChannel(data.channels[v.c]));
  }, [data, f, okChannel]);

  const pick = useCallback((id: string, video: LfVideo | null = null) => setOpen({ id, video }), []);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-[20px] font-extrabold tracking-tight">롱폼 대시보드</h1>
        <Tabs value={view} onChange={go} items={[['board', '대시보드'], ['channels', '채널 탐색']]} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {data && <span className="text-[12.5px] text-muted-foreground">{busy ? '불러오는 중' : `${ago(data.at)} 업데이트`}</span>}
          {index && data && (
            <Select
              label="기준 날짜"
              value={data.day}
              onChange={(d) => void load(d)}
              options={[...index.days].reverse().map((d) => [d, `${mdLong(d)} 기준${d === index.latest ? ' (최신)' : ''}`] as const)}
            />
          )}
          {data && (
            <button onClick={() => setRules(true)} className="h-9 rounded-[10px] border px-3 text-[13px] font-bold" style={{ borderColor: 'var(--line)' }}>
              급상승 기준
            </button>
          )}
        </div>
      </div>

      {err && <p className="mt-10 text-center text-[14px] text-muted-foreground">{err}</p>}
      {!data && !err && <p className="mt-10 text-center text-[14px] text-muted-foreground">불러오는 중</p>}
      {data && index && (
        <>
          <Filters f={f} setF={setF} />
          <div className={'mt-5 space-y-6 ' + (busy ? 'opacity-60' : '')}>
            {view === 'board' ? (
              <Board data={data} index={index} videos={videos} f={f} setF={setF} okChannel={okChannel} pick={pick} onDay={(d) => void load(d)} />
            ) : (
              <Explore data={data} videos={videos} f={f} okChannel={okChannel} pick={pick} />
            )}
          </div>
        </>
      )}
      {open && data?.channels[open.id] && <Drawer id={open.id} c={data.channels[open.id]} video={open.video} settings={data.settings} onClose={close} />}
      {rules && data && (
        <Rules
          s={data.settings}
          editable={onPc}
          onClose={closeRules}
          onSaved={() => {
            setRules(false);
            void load('', true);
          }}
        />
      )}
    </div>
  );
}

/* ───────────── 거르기 ───────────── */

function Filters({ f, setF }: { f: Filter; setF: (f: Filter) => void }) {
  const [more, setMore] = useState(false);
  const up = (x: Partial<Filter>) => setF({ ...f, ...x });
  const used = [f.format, f.ai, f.topic, f.subs, f.mult, f.days !== 30].filter(Boolean).length;
  const dirty = used > 0 || f.fit || f.country !== 'ALL';
  return (
    <div className="sticky top-[60px] z-20 -mx-4 mt-4 border-b px-4 py-3 sm:-mx-6 sm:px-6" style={{ background: 'hsl(var(--background))', borderColor: 'var(--line)' }}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-[10px] p-1" style={{ background: 'var(--chip)' }} role="group" aria-label="나라">
          {(Object.keys(COUNTRY_LABEL) as Country[]).map((k) => (
            <button
              key={k}
              aria-pressed={f.country === k}
              onClick={() => up({ country: k })}
              className={'h-7 rounded-lg px-3 text-[13px] font-bold ' + (f.country === k ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
              style={f.country === k ? { background: 'var(--panel)' } : undefined}
            >
              {COUNTRY_LABEL[k]}
            </button>
          ))}
        </div>
        <Info>
          나라는 영상 제목의 언어와 채널이 등록한 나라로 가립니다. 세 나라가 아닌 채널은 뺐습니다. 15분 이하 롱폼을 올리는 채널만 모으고, 쇼츠와 라이브 다시보기는 뺍니다.
        </Info>
        <label className="flex h-9 cursor-pointer items-center gap-2 px-1 text-[13px] font-bold">
          <input type="checkbox" checked={f.fit} onChange={(e) => up({ fit: e.target.checked })} className="h-4 w-4" style={{ accentColor: 'var(--accent-solid)' }} />
          적합 채널만
        </label>
        <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="h-9 rounded-[10px] border px-3 text-[13px] font-bold" style={{ borderColor: more || used ? 'var(--accent-solid)' : 'var(--line)' }}>
          상세 필터{used ? ` ${used}` : ''}
        </button>
        {dirty && (
          <button onClick={() => setF(NONE)} className="h-9 px-2 text-[13px] font-bold text-muted-foreground hover:text-foreground">
            초기화
          </button>
        )}
      </div>
      {more && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Select label="제작 방식" value={f.format} onChange={(v) => up({ format: v })} options={[['', '제작 방식: 전체'], ...FORMATS.map((x) => [x, x] as const)]} />
          <Select label="AI 제작" value={f.ai} onChange={(v) => up({ ai: v })} options={[['', 'AI 제작: 전체'], ...Object.entries(AI_LABEL), ['none', '분석 전']]} />
          <Select label="주제" value={f.topic} onChange={(v) => up({ topic: v })} options={[['', '주제: 전체'], ...TOPICS.map((x) => [x, x] as const)]} />
          <Select label="구독자 수" value={String(f.subs)} onChange={(v) => up({ subs: Number(v) })} options={[['0', '구독자 수: 전체'], ['10000', '1만 명 미만'], ['50000', '5만 명 미만'], ['100000', '10만 명 미만']]} />
          <Select label="평균 대비" value={String(f.mult)} onChange={(v) => up({ mult: Number(v) })} options={[['0', '평균 대비: 기준 이상 전부'], ['5', '평균 대비 5배 이상'], ['10', '평균 대비 10배 이상'], ['50', '평균 대비 50배 이상']]} />
          <Select label="올린 기간" value={String(f.days)} onChange={(v) => up({ days: Number(v) })} options={[['30', '최근 30일'], ['7', '최근 7일'], ['1', '최근 24시간']]} />
        </div>
      )}
    </div>
  );
}

/* ───────────── 대시보드 ───────────── */

const METRICS = [
  ['rising', '급상승 영상', '개'],
  ['risingCh', '급상승 영상이 나온 채널', '개'],
  ['faceless', '페이스리스 채널', '개'],
  ['fit', '적합 채널', '개'],
  ['small', '가내수공업 채널', '개'],
  ['analyzed', '분석한 채널', '개'],
] as const;
type Metric = (typeof METRICS)[number][0];

type BoardProps = {
  data: LfDay;
  index: LfIndex;
  videos: LfVideo[];
  f: Filter;
  setF: (f: Filter) => void;
  okChannel: (c: LfChannel | undefined) => boolean;
  pick: (id: string, v?: LfVideo | null) => void;
  onDay: (d: string) => void;
};

function Board({ data, index, videos, f, setF, okChannel, pick, onDay }: BoardProps) {
  const st: LfStat = data.stat[f.country];
  const [metric, setMetric] = useState<Metric>('rising');
  const [chSort, setChSort] = useState<'score' | 'grow'>('score');
  const [vSort, setVSort] = useState<'x' | 'v' | 'h'>('x');
  const [win, setWin] = useState('7');
  const [word, setWord] = useState('');
  const grid = useRef<HTMLElement>(null);

  const small = useMemo(
    () =>
      Object.entries(data.channels)
        .filter(([, c]) => c.sm && okChannel(c))
        .sort(([, a], [, b]) => (chSort === 'score' ? (b.o ?? 0) - (a.o ?? 0) : (diff(b) ?? -1e12) - (diff(a) ?? -1e12))),
    [data, okChannel, chSort]
  );
  const sorted = useMemo(() => (vSort === 'x' ? videos : [...videos].sort((a, b) => b[vSort] - a[vSort])), [videos, vSort]);
  const group = `${f.country}${f.fit ? 1 : 0}`;
  const words = data.keywords[group] ?? [];
  const topics = data.topics[`${group}:${win}`] ?? [];
  const hist = index.hist.slice(-31);
  const cur = hist.find((h) => h.d === data.day);
  const before = cur ? hist[hist.indexOf(cur) - 1] : undefined;
  const delta = cur && before ? cur[f.country][metric] - before[f.country][metric] : null;
  const toGrid = () => setTimeout(() => grid.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);

  return (
    <>
      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-[16px] font-extrabold">{data.day === index.latest ? '오늘의 채널 현황' : '채널 현황'}</h2>
          <span className="text-[12.5px] text-muted-foreground">
            {f.country === 'ALL' ? '한국 · 미국 · 일본' : COUNTRY_LABEL[f.country]} · {mdLong(data.day)} 기준
          </span>
        </div>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border sm:grid-cols-5" style={{ background: 'var(--line)', borderColor: 'var(--line)' }}>
          {(
            [
              ['분석한 채널', st.analyzed],
              ['새로 추가된 채널', index.hist[0]?.d === data.day ? null : st.new],
              ['롱폼 채널', st.longform],
              ['페이스리스 채널', st.faceless],
              ['적합 채널', st.fit],
            ] as const
          ).map(([t, n]) => (
            <div key={t} className="p-4" style={{ background: 'var(--panel)' }}>
              <p className="text-[12.5px] text-muted-foreground">{t}</p>
              <p className="mt-1 text-[22px] font-extrabold">
                {n === null ? <span className="text-[15px] font-bold text-muted-foreground">내일부터</span> : nf.format(n)}
                {n !== null && <span className="ml-0.5 text-[13px] font-bold text-muted-foreground">개</span>}
              </p>
            </div>
          ))}
          <p className="p-4 text-[12px] leading-relaxed text-muted-foreground sm:col-span-5 sm:py-2.5" style={{ background: 'var(--panel)' }}>
            페이스리스·적합은 Claude가 분류를 마친 {nf.format(st.judged)}개 가운데 센 숫자입니다. 하루에 최대 320개씩 늘어납니다.
          </p>
        </div>
      </section>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-extrabold">날짜별 추이</h2>
            <p className="mt-0.5 text-[13px]">
              <b>
                {mdLong(data.day)} {METRICS.find((m) => m[0] === metric)![1]} {nf.format(st[metric])}개
              </b>
              {delta != null && <span className="ml-2 text-muted-foreground">전날보다 {delta >= 0 ? '+' : ''}{nf.format(delta)}</span>}
            </p>
          </div>
          <Info>매일 아침 한 번 모은 결과를 날짜별로 남깁니다. 막대를 누르면 이 화면 전체가 그날 결과로 바뀝니다. 나라를 고르면 그 나라 숫자로 바뀝니다.</Info>
        </div>
        <div className="my-3">
          <Tabs value={metric} onChange={setMetric} items={METRICS.map((m) => [m[0], m[1]] as const)} />
        </div>
        <Bars
          bars={hist.map((h) => ({
            key: h.d,
            label: md(h.d),
            value: h[f.country][metric],
            text: num(h[f.country][metric]),
            on: h.d === data.day,
            disabled: !index.days.includes(h.d),
            tip: `${mdLong(h.d)} ${nf.format(h[f.country][metric])}개`,
          }))}
          onPick={onDay}
        />
        {hist.length < 2 && <p className="mt-2 text-[12.5px] text-muted-foreground">오늘이 첫 기록입니다. 내일부터 막대가 하루에 하나씩 늘어납니다.</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[5fr_6fr]">
        <Card className="min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold">
              지금 뜨는 가내수공업 채널 <span className="text-[13px] font-bold text-muted-foreground">{nf.format(small.length)}</span>
            </h2>
            <Info>
              얼굴과 촬영 없이 편집으로 만드는 채널만 모았습니다. 점수는 가장 인기 있는 영상 5개의 조회수 중간값을 구독자로 나눈 값입니다. {data.settings.ch_ratio}배 이상이고 최근 {data.settings.ch_active}일 안에 롱폼을 올린 채널만 나옵니다.
            </Info>
          </div>
          <Tabs value={chSort} onChange={setChSort} items={[['score', '점수순'], ['grow', '구독자 증가순']]} />
          <ul className="mt-2 max-h-[440px] space-y-1.5 overflow-y-auto pr-1">
            {small.map(([id, c]) => (
              <li key={id}>
                <button onClick={() => pick(id)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:opacity-90" style={{ background: 'var(--subtle)' }}>
                  <Avatar src={c.t} size={56} square />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px]">{c.n}</b>
                    <Subs c={c} />
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {[countries(c.r), c.tp[0], `인기 영상 ${num(c.pm)}회`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <b className="text-[16px] tabular-nums">{times(c.o)}</b>
                    <Level x={c.o ?? 0} />
                  </span>
                </button>
              </li>
            ))}
            {!small.length && <Empty text={data.stat.ALL.judged ? '조건에 맞는 채널이 없습니다.' : '채널 분류가 아직 끝나지 않았습니다. 분류가 끝나면 채워집니다.'} />}
          </ul>
        </Card>

        <Card className="min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold">
              조회수 급상승 영상 <span className="text-[13px] font-bold text-muted-foreground">{nf.format(videos.length)}</span>
            </h2>
            <span className="flex items-center gap-2">
              <button onClick={toGrid} className="text-[13px] font-bold text-brand hover:underline">
                전체 보기 →
              </button>
              <Info>
                최근 {data.settings.max_age}일 롱폼 중 그 채널 평소 조회수의 {data.settings.mult}배를 넘고 조회수 {nf.format(data.settings.min_views)}회 이상인 영상입니다. 배수가 높은 것부터 나라마다 최대 1,000개까지 담습니다.
              </Info>
            </span>
          </div>
          <Tabs value={vSort} onChange={setVSort} items={[['x', '평균 대비'], ['v', '조회수순'], ['h', '시간당 조회수순']]} />
          <ul className="mt-2 max-h-[440px] space-y-1.5 overflow-y-auto pr-1">
            {sorted.slice(0, 100).map((v) => (
              <li key={v.i}>
                <button onClick={() => pick(v.c, v)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:opacity-90" style={{ background: 'var(--subtle)' }}>
                  <Thumb id={v.i} sec={v.d} className="w-[100px]" />
                  <span className="min-w-0 flex-1">
                    <b className="line-clamp-1 text-[13.5px]">{v.t}</b>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {data.channels[v.c].n} · 조회수 {num(v.v)}회
                    </span>
                    <span className="block truncate text-[12px] text-muted-foreground">{streak(v)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <b className="text-[16px] tabular-nums">{times(v.x)}</b>
                    <span className="block text-[12px] tabular-nums text-muted-foreground">{num(v.h)}회/시간</span>
                  </span>
                </button>
              </li>
            ))}
            {!sorted.length && <Empty text="조건에 맞는 영상이 없습니다." />}
          </ul>
        </Card>
      </div>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-[16px] font-extrabold">영상 제목에 자주 쓰인 키워드</h2>
          <span className="text-[12.5px] text-muted-foreground">최근 7일</span>
          <Info>최근 7일 롱폼 제목에 3번 넘게 나온 말입니다. 퍼센트는 그 전 7일과 비교한 값입니다. 한 채널이 같은 말을 되풀이하면 3번까지만 셉니다. 나라와 「적합 채널만」만 적용됩니다.</Info>
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {words.map(([w, n, , g, v]) => (
            <button
              key={w}
              aria-pressed={word === w}
              onClick={() => {
                setWord(word === w ? '' : w);
                if (word !== w) toGrid();
              }}
              className="w-[230px] shrink-0 rounded-xl border p-3 text-left"
              style={{ background: 'var(--panel)', borderColor: word === w ? 'var(--accent-solid)' : 'var(--line)' }}
            >
              <span className="flex items-center gap-2 text-[12px] text-muted-foreground">
                <Chip strong={g == null || g > 0}>{g == null ? '새로 나옴' : `${g > 0 ? '+' : ''}${nf.format(g)}%`}</Chip>
                제목에 {nf.format(n)}회
              </span>
              <span className="mt-1.5 flex items-baseline justify-between gap-2">
                <b className="truncate text-[15px]">{w}</b>
                <span className="shrink-0 text-[12px] text-muted-foreground">{num(v)}회 조회</span>
              </span>
            </button>
          ))}
          {!words.length && <Empty text="세 번 넘게 나온 말이 없습니다." />}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2">
          <h2 className="text-[16px] font-extrabold">조회수 상위 주제</h2>
          <Select label="주제 기간" value={win} onChange={setWin} options={[['1', '최근 24시간'], ['7', '최근 7일'], ['30', '최근 30일']]} />
          <Info>채널마다 주제를 하나로 보고, 그 기간에 올린 롱폼의 조회수를 더했습니다. 아직 분류하지 않은 채널은 유튜브에 등록된 분야로 셉니다.</Info>
        </div>
        <div className="flex gap-2.5 overflow-x-auto pb-2">
          {topics.map(([k, ch, act, n, v]) => (
            <button
              key={k}
              aria-pressed={f.topic === k}
              onClick={() => setF({ ...f, topic: f.topic === k ? '' : k })}
              className="w-[240px] shrink-0 rounded-xl border p-3 text-left"
              style={{ background: 'var(--panel)', borderColor: f.topic === k ? 'var(--accent-solid)' : 'var(--line)' }}
            >
              <span className="flex items-baseline justify-between gap-2">
                <b className="text-[14.5px]">{k}</b>
                <span className="text-[12px] text-muted-foreground">조회수 {num(v)}회</span>
              </span>
              <span className="mt-1 block text-[12px] text-muted-foreground">
                채널 {nf.format(ch)}개 중 {nf.format(act)}개가 영상 {nf.format(n)}개 업로드
              </span>
            </button>
          ))}
        </div>
      </section>

      <Grid anchor={grid} data={data} videos={videos} f={f} word={word} clearWord={() => setWord('')} pick={pick} />
    </>
  );
}

const Empty = ({ text }: { text: string }) => <li className="list-none py-8 text-center text-[13px] text-muted-foreground">{text}</li>;

const Subs = ({ c }: { c: LfChannel }) => {
  const d = diff(c);
  return (
    <span className="block truncate text-[12px] text-muted-foreground">
      구독자 {c.s == null ? '비공개' : `${num(c.s)}명`} {d != null ? <b className="text-foreground">{d >= 0 ? '+' : ''}{nf.format(d)}명</b> : '· 오늘 첫 수집'}
    </span>
  );
};

/** 3·5·10·30·100배를 넘을 때마다 한 칸 */
function Level({ x }: { x: number }) {
  const n = [3, 5, 10, 30, 100].filter((v) => x >= v).length;
  return (
    <span className="mt-1 flex justify-end gap-[3px]" aria-hidden>
      {[1, 2, 3, 4, 5].map((k) => (
        <span key={k} className="h-[3px] w-2.5 rounded-full" style={{ background: k <= n ? 'var(--accent-solid)' : 'var(--border-dashed)' }} />
      ))}
    </span>
  );
}

const SORTS = [
  ['x', '상승률순'],
  ['v', '조회수순'],
  ['h', '시간당 조회수순'],
  ['k', '연속 급상승순'],
  ['p', '최신순'],
] as const;
type Sort = (typeof SORTS)[number][0];

function Grid({ anchor, data, videos, f, word, clearWord, pick }: { anchor: React.RefObject<HTMLElement>; data: LfDay; videos: LfVideo[]; f: Filter; word: string; clearWord: () => void; pick: BoardProps['pick'] }) {
  const [sort, setSort] = useState<Sort>('x');
  const [look, setLook] = useState<'list' | '4' | '3'>('4');
  const [n, setN] = useState(40);
  const list = useMemo(() => {
    const parts = word.toLowerCase().split(' ').filter(Boolean);
    const xs = parts.length ? videos.filter((v) => parts.every((p) => v.t.toLowerCase().includes(p))) : [...videos];
    return xs.sort((a, b) => b[sort] - a[sort] || b.x - a.x);
  }, [videos, sort, word]);
  useEffect(() => setN(40), [list]);
  const total = data.stat[f.country].rising;
  return (
    <section ref={anchor} className="scroll-mt-32">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[18px] font-extrabold">급상승 영상 {nf.format(list.length)}개</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {f.days === 1 ? '최근 24시간' : `최근 ${f.days}일`} · 채널 평소의 {f.mult || data.settings.mult}배 이상 · 전체 {nf.format(total)}개 중 상위
            {word && (
              <button onClick={clearWord} className="ml-2 font-bold text-foreground underline">
                「{word}」 들어간 제목만 보는 중 ×
              </button>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select label="정렬" value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS} />
          <Tabs value={look} onChange={setLook} items={[['list', '목록'], ['4', '4열'], ['3', '3열']]} />
        </div>
      </div>
      <ul className={look === 'list' ? 'space-y-1.5' : `grid gap-x-4 gap-y-6 sm:grid-cols-2 ${look === '4' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {list.slice(0, n).map((v) => {
          const c = data.channels[v.c];
          return (
            <li key={v.i} className="min-w-0">
              <button onClick={() => pick(v.c, v)} className={'w-full text-left ' + (look === 'list' ? 'flex items-center gap-3 rounded-xl p-2' : '')} style={look === 'list' ? { background: 'var(--panel)' } : undefined}>
                <Thumb id={v.i} sec={v.d} className={look === 'list' ? 'w-[140px]' : 'w-full'} />
                <span className={'flex min-w-0 gap-2.5 ' + (look === 'list' ? '' : 'mt-2')}>
                  <Avatar src={c.t} size={32} />
                  <span className="min-w-0">
                    <b className="line-clamp-2 text-[13.5px] leading-snug">{v.t}</b>
                    <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{c.n}</span>
                    <span className="block truncate text-[12px] text-muted-foreground">{streak(v)}</span>
                    <span className="block text-[12px] text-muted-foreground">
                      조회수 {num(v.v)}회 · {since(v.p)}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      <Chip strong>평균 대비 {times(v.x)}</Chip>
                      <Chip>시간당 {num(v.h)}회</Chip>
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="py-10 text-center text-[13px] text-muted-foreground">조건에 맞는 영상이 없습니다.</p>}
      {n < list.length && <More onClick={() => setN(n + 60)} left={list.length - n} />}
    </section>
  );
}

const More = ({ onClick, left }: { onClick: () => void; left: number }) => (
  <button onClick={onClick} className="mx-auto mt-6 block h-10 rounded-[10px] px-5 text-[13.5px] font-bold" style={{ background: 'var(--chip)' }}>
    더 보기 ({nf.format(left)}개 남음)
  </button>
);

/* ───────────── 채널 탐색 ───────────── */

const CH_SORTS = [
  ['best', '최고 상승률순'],
  ['n', '급상승 영상 많은 순'],
  ['a', '평균 조회수순'],
  ['x', '구독자 대비 조회수순'],
  ['grow', '구독자 증가순'],
  ['s', '구독자 많은 순'],
  ['l', '최근 업로드순'],
] as const;
type ChSort = (typeof CH_SORTS)[number][0];

function Explore({ data, videos, f, okChannel, pick }: { data: LfDay; videos: LfVideo[]; f: Filter; okChannel: BoardProps['okChannel']; pick: BoardProps['pick'] }) {
  const [day, setDay] = useState('');
  const [tab, setTab] = useState<'rising' | 'fit'>('rising');
  const [sort, setSort] = useState<ChSort>('best');
  const [q, setQ] = useState('');
  const [n, setN] = useState(50);

  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const v of videos) m.set(dayOf(v.p), (m.get(dayOf(v.p)) ?? 0) + 1);
    const end = Math.floor(new Date(data.at).getTime() / 1000);
    return Array.from({ length: Math.max(2, f.days) }, (_, k) => dayOf(end - (Math.max(2, f.days) - 1 - k) * 86400)).map((d) => [d, m.get(d) ?? 0] as const);
  }, [videos, data.at, f.days]);
  const shown = useMemo(() => (day ? videos.filter((v) => dayOf(v.p) === day) : videos), [videos, day]);
  const rows = useMemo(() => {
    const best = new Map<string, { v: LfVideo; n: number }>();
    for (const v of shown) {
      const b = best.get(v.c);
      if (!b) best.set(v.c, { v, n: 1 });
      else {
        b.n++;
        if (v.x > b.v.x) b.v = v;
      }
    }
    return { best, rising: [...best.keys()], fit: Object.keys(data.channels).filter((id) => data.channels[id].fit && okChannel(data.channels[id]) && (!day || best.has(id))) };
  }, [shown, data, okChannel, day]);
  const list = useMemo(() => {
    const word = q.trim().toLowerCase();
    const ids = (tab === 'rising' ? rows.rising : rows.fit).filter((id) => !word || `${data.channels[id].n} ${data.channels[id].h}`.toLowerCase().includes(word));
    const val = (id: string): number => {
      const c = data.channels[id];
      switch (sort) {
        case 'best':
          return rows.best.get(id)?.v.x ?? 0;
        case 'n':
          return rows.best.get(id)?.n ?? 0;
        case 'x':
          return c.o ?? c.x ?? 0;
        case 'grow':
          return diff(c) ?? -1e12;
        default:
          return c[sort] ?? 0;
      }
    };
    return ids.map((id) => [id, val(id)] as const).sort((a, b) => b[1] - a[1]);
  }, [tab, rows, sort, q, data]);
  useEffect(() => setN(50), [list]);

  return (
    <>
      <p className="text-[13px] text-muted-foreground">평소보다 조회수가 크게 오른 영상이 있는 롱폼 채널입니다. 따라 만들기 좋은 채널만 보려면 「적합 채널 전체」를 누르세요.</p>
      <Card>
        <h2 className="text-[16px] font-extrabold">업로드 날짜별 급상승 영상</h2>
        <p className="mb-3 mt-0.5 text-[12.5px] text-muted-foreground">
          급상승 영상이 언제 올라온 것인지 센 숫자입니다. 막대를 누르면 그날 올라온 영상과 채널만 봅니다.
          {day && (
            <button onClick={() => setDay('')} className="ml-2 font-bold text-foreground underline">
              {mdLong(day)}만 보는 중 ×
            </button>
          )}
        </p>
        <Bars bars={byDay.map(([d, c]) => ({ key: d, label: md(d), value: c, text: nf.format(c), on: !day || d === day, tip: `${mdLong(d)} ${c}개` }))} onPick={(d) => setDay(d === day ? '' : d)} height={100} />
      </Card>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              ['rising', `급상승 영상이 있는 채널 ${nf.format(rows.rising.length)}`],
              ['fit', `적합 채널 전체 ${nf.format(rows.fit.length)}`],
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="채널 이름 찾기"
              aria-label="채널 이름 찾기"
              className="h-9 w-[150px] rounded-[10px] border px-2.5 text-[13px]"
              style={{ background: 'var(--surface-input)', borderColor: 'var(--line)' }}
            />
            <Select label="채널 정렬" value={sort} onChange={(v) => setSort(v as ChSort)} options={CH_SORTS} />
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead>
              <tr className="text-[12.5px] text-muted-foreground">
                {['채널', '제작 방식', '평균 조회수', '급상승 영상', '최고 기록'].map((h, k) => (
                  <th key={h} className={'whitespace-nowrap px-2 py-2 font-bold ' + (k === 2 || k === 3 ? 'text-right' : '')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.slice(0, n).map(([id]) => {
                const c = data.channels[id];
                const b = rows.best.get(id);
                return (
                  <tr key={id} onClick={() => pick(id)} className="cursor-pointer border-t align-top hover:opacity-80" style={{ borderColor: 'var(--line)' }}>
                    <td className="px-2 py-3">
                      <button onClick={(e) => (e.stopPropagation(), pick(id))} className="flex max-w-[300px] gap-3 text-left">
                        <Avatar src={c.t} size={44} />
                        <span className="min-w-0">
                          <b className="block truncate text-[13.5px]">{c.n}</b>
                          <Subs c={c} />
                          <span className="block truncate text-[12px] text-muted-foreground">{[countries(c.r), makeText(c)].join(' · ')}</span>
                        </span>
                      </button>
                    </td>
                    <td className="px-2 py-3">
                      {c.j ? c.f.join(' · ') : <span className="text-muted-foreground">분석 전</span>}
                      {c.fit ? <b className="mt-0.5 block text-[12px] text-brand">적합 채널</b> : c.fl ? <span className="mt-0.5 block text-[12px] text-muted-foreground">페이스리스</span> : null}
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums">
                      <b>{num(c.a)}회</b>
                      <span className="block whitespace-nowrap text-[12px] text-muted-foreground">{c.x != null ? `구독자의 ${times(c.x)}` : ''}</span>
                    </td>
                    <td className="px-2 py-3 text-right tabular-nums">
                      <b>{nf.format(b?.n ?? 0)}개</b>
                    </td>
                    <td className="px-2 py-3">
                      {b ? (
                        <button onClick={(e) => (e.stopPropagation(), pick(id, b.v))} className="flex max-w-[280px] items-center gap-2 text-left">
                          <Thumb id={b.v.i} className="w-[72px]" />
                          <span className="min-w-0">
                            <b className="tabular-nums">{times(b.v.x)}</b>
                            <span className="line-clamp-1 text-[12px] text-muted-foreground">{b.v.t}</span>
                          </span>
                        </button>
                      ) : (
                        <span className="text-muted-foreground">최근 급상승 없음</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!list.length && <p className="py-10 text-center text-[13px] text-muted-foreground">조건에 맞는 채널이 없습니다.</p>}
        {n < list.length && <More onClick={() => setN(n + 100)} left={list.length - n} />}
      </Card>
    </>
  );
}
