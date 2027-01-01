'use client';

import { useRef, useState } from 'react';
import { strToU8, zipSync } from 'fflate';
import { toast } from 'sonner';
import { dateList, daysBetween, isDate } from '@/lib/coupang/calc';
import {
  collect, collectItems, datesInName, type Day, type Detected, detect, FIELDS, KIND_LABEL, type Mapping, mapHeaders, missingFields, type ReportKind,
} from '@/lib/coupang/reports';
import { readSheet, type Sheet } from '@/lib/coupang/sheet';
import { download } from './manage';
import { Btn, call, Card, type Ctx, Field, inputClass, inputStyle, num, Tag, won } from './ui';

type Picked = { id: number; name: string; sheet: Sheet; error?: string; found: Detected | null; from: string; to: string; open: boolean };

/** 서버 한 번에 받을 수 있는 크기(4.5MB) 안으로 나눈다 */
const CHUNK = 2_500_000;

export function ImportTab({ ctx }: { ctx: Ctx }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] xl:items-start">
      <Files ctx={ctx} />
      <div className="space-y-4">
        <Collector ctx={ctx} />
        <Card title="어떤 파일을 넣나요">
          <ul className="space-y-2 text-[13px] text-muted-foreground">
            <li><b className="text-foreground">판매 실적</b> WING의 판매분석에서 받은 엑셀. 옵션 ID, 매출, 판매량 칸이 있으면 돼요.</li>
            <li><b className="text-foreground">광고 보고서</b> 쿠팡 광고센터 보고서. 날짜별·키워드까지 나오게 받으면 「광고 제외 검토」까지 채워져요.</li>
            <li><b className="text-foreground">재고</b> 옵션 ID와 재고 수량이 있는 엑셀.</li>
            <li><b className="text-foreground">원가표</b> 「상품·원가」에서 받아 채운 엑셀.</li>
          </ul>
          <p className="mt-3 text-[12px] text-muted-foreground">같은 날짜를 다시 올리면 새 파일로 바뀌어요. 같은 날의 광고 보고서가 여러 개면 한 번에 같이 올려 주세요.</p>
        </Card>
      </div>
    </div>
  );
}

function Files({ ctx }: { ctx: Ctx }) {
  const [files, setFiles] = useState<Picked[]>([]);
  const [busy, setBusy] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const add = async (list: FileList | File[]) => {
    setBusy('파일을 읽는 중…');
    for (const file of [...list]) {
      const id = ++seq.current;
      const name = file.name;
      const span = datesInName(name);
      const base = { id, name, from: span?.from ?? '', to: span?.to ?? '', open: false };
      try {
        const sheet = await readSheet(file);
        const found = detect(sheet) ?? detect(sheet, 'sales');
        setFiles((f) => [...f, { ...base, sheet, found, open: !found || missingFields(found.kind, found.mapping).length > 0, error: found ? undefined : '표를 찾지 못했어요' }]);
      } catch (e) {
        setFiles((f) => [...f, { ...base, sheet: [], found: null, error: e instanceof Error ? e.message : '읽지 못했어요' }]);
      }
    }
    setBusy('');
  };
  const patch = (id: number, p: Partial<Picked>) => setFiles((f) => f.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const ready = files.filter((f) => f.found && !problem(f));
  const waiting = files.length - ready.length;

  const save = async () => {
    if (ctx.data.demo) return void toast.info('예시를 보는 중이에요. 「내 자료 보기」를 누른 뒤 저장해 주세요');
    try {
      const done: string[] = [];
      for (const kind of ['sales', 'ads'] as const) {
        const mine = ready.filter((f) => f.found!.kind === kind);
        if (!mine.length) continue;
        const { days } = collect(kind, mine.map(sourceOf));
        const batches = split(days);
        for (const [i, b] of batches.entries()) {
          setBusy(`${KIND_LABEL[kind]} 저장 중 ${i + 1}/${batches.length}`);
          await call('/api/coupang/import', { kind, fileName: mine.map((f) => f.name).join(', ').slice(0, 300), days: b });
        }
        done.push(`${KIND_LABEL[kind]} ${days.length}일`);
      }
      for (const f of ready.filter((x) => x.found!.kind === 'stock' || x.found!.kind === 'cost')) {
        const d = f.found!;
        setBusy(`${KIND_LABEL[d.kind]} 저장 중`);
        const items = collectItems(d.kind as 'stock' | 'cost', f.sheet, d.headerRow, d.mapping);
        for (let i = 0; i < items.length; i += 5000) await call('/api/coupang/import', { kind: 'items', items: items.slice(i, i + 5000) });
        done.push(`${KIND_LABEL[d.kind]} ${items.length}개`);
      }
      toast.success(`저장했어요: ${done.join(', ')}`);
      setFiles((f) => f.filter((x) => !ready.includes(x)));
      await ctx.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '저장하지 못했어요');
    }
    setBusy('');
  };

  return (
    <Card title="파일 넣기" note="파일은 이 브라우저에서 읽고, 필요한 숫자만 저장해요">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
        className="rounded-[16px] border-2 border-dashed px-4 py-8 text-center"
        style={{ borderColor: over ? 'var(--accent-solid)' : 'var(--border-dashed)' }}
      >
        <p className="mb-3 text-[13px] text-muted-foreground">엑셀(.xlsx)이나 CSV를 끌어다 놓거나</p>
        <Btn tone="main" onClick={() => input.current?.click()} disabled={!!busy}>파일 고르기</Btn>
        <input ref={input} type="file" multiple accept=".xlsx,.xlsm,.csv,.tsv,.txt" className="hidden" aria-label="쿠팡 파일" onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ''; }} />
      </div>
      <div className="mt-3 space-y-3">
        {files.map((f) => <FileCard key={f.id} f={f} patch={(p) => patch(f.id, p)} remove={() => setFiles((x) => x.filter((y) => y.id !== f.id))} />)}
      </div>
      {files.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <span className="text-[12.5px] text-muted-foreground">{busy || (waiting ? `확인이 필요한 파일 ${waiting}개는 빼고 저장해요` : '')}</span>
          <Btn tone="main" onClick={save} disabled={!!busy || !ready.length}>{ready.length}개 파일 저장</Btn>
        </div>
      )}
      {files.length === 0 && busy && <p className="mt-3 text-[12.5px] text-muted-foreground">{busy}</p>}
    </Card>
  );
}

const sourceOf = (f: Picked) => ({ sheet: f.sheet, headerRow: f.found!.headerRow, mapping: f.found!.mapping, period: isDate(f.from) && isDate(f.to) ? { from: f.from, to: f.to } : null });
const isDaily = (k: ReportKind) => k === 'sales' || k === 'ads';

/** 저장 전에 사람이 정해 줘야 하는 것 */
function problem(f: Picked): string | null {
  if (f.error || !f.found) return f.error ?? '읽지 못했어요';
  const miss = missingFields(f.found.kind, f.found.mapping);
  if (miss.length) return `어느 칸인지 골라 주세요: ${miss.join(', ')}`;
  if (isDaily(f.found.kind) && f.found.mapping.date === undefined) {
    if (!isDate(f.from) || !isDate(f.to)) return '파일에 날짜 칸이 없어요. 며칠 자료인지 골라 주세요';
    const n = daysBetween(f.from, f.to);
    if (n < 1 || n > 370) return '기간을 다시 골라 주세요';
  }
  if (f.found.kind === 'cost' && ['unitCost', 'logistics', 'feeRate'].every((k) => f.found!.mapping[k as 'unitCost'] === undefined)) return '원가 칸을 골라 주세요';
  return null;
}

function split(days: Day[]): Day[][] {
  const out: Day[][] = [];
  let size = Infinity;
  for (const d of days) {
    const n = JSON.stringify(d).length * 2; // 한글은 바이트가 더 크다
    if (size + n > CHUNK || (out.at(-1)?.length ?? 0) >= 60) {
      out.push([]);
      size = 0;
    }
    out.at(-1)!.push(d);
    size += n;
  }
  return out;
}

function FileCard({ f, patch, remove }: { f: Picked; patch: (p: Partial<Picked>) => void; remove: () => void }) {
  const d = f.found;
  const bad = problem(f);
  const setMap = (mapping: Mapping) => d && patch({ found: { ...d, mapping } });
  const needPeriod = d && isDaily(d.kind) && d.mapping.date === undefined;
  return (
    <div className="rounded-[16px] border p-3.5" style={{ borderColor: 'var(--line)' }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[13px] font-bold" title={f.name}>{f.name}</span>
        {d && (
          <select
            value={d.kind}
            aria-label={`${f.name} 종류`}
            onChange={(e) => {
              const kind = e.target.value as ReportKind;
              const found = detect(f.sheet, kind) ?? { ...d, kind, mapping: mapHeaders(kind, d.headers) };
              patch({ found, open: missingFields(kind, found.mapping).length > 0 });
            }}
            className={inputClass}
            style={{ ...inputStyle, width: 120 }}
          >
            {(Object.keys(KIND_LABEL) as ReportKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        )}
        <Btn onClick={remove}>빼기</Btn>
      </div>
      <p className="mt-2 text-[12.5px]">{bad ? <span style={{ color: 'var(--red)' }}>{bad}</span> : <Preview f={f} />}</p>
      {needPeriod && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-[340px]">
          <Field label="첫날">{(id) => <input id={id} type="date" value={f.from} onChange={(e) => patch({ from: e.target.value, to: f.to && f.to >= e.target.value ? f.to : e.target.value })} className={inputClass} style={inputStyle} />}</Field>
          <Field label="마지막 날">{(id) => <input id={id} type="date" value={f.to} onChange={(e) => patch({ to: e.target.value })} className={inputClass} style={inputStyle} />}</Field>
        </div>
      )}
      {d && (
        <>
          <button type="button" aria-expanded={f.open} onClick={() => patch({ open: !f.open })} className="mt-2 text-[12px] font-bold text-muted-foreground hover:text-foreground">
            {f.open ? '칸 맞추기 접기' : '칸 맞추기'}
          </button>
          {f.open && (
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {FIELDS[d.kind].map((field) => (
                <Field key={field.key} label={field.label + (field.required ? ' (필수)' : '')}>
                  {(id) => (
                    <select
                      id={id}
                      value={d.mapping[field.key] ?? ''}
                      onChange={(e) => {
                        const next = { ...d.mapping };
                        if (e.target.value === '') delete next[field.key];
                        else next[field.key] = Number(e.target.value);
                        setMap(next);
                      }}
                      className={inputClass}
                      style={inputStyle}
                    >
                      <option value="">없음</option>
                      {d.headers.map((h, i) => h && <option key={i} value={i}>{h}</option>)}
                    </select>
                  )}
                </Field>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 저장하기 전에 합계를 보여 준다 — 쿠팡 화면의 합계와 바로 견줘 볼 수 있게 */
function Preview({ f }: { f: Picked }) {
  const d = f.found!;
  if (d.kind === 'stock' || d.kind === 'cost') {
    const items = collectItems(d.kind, f.sheet, d.headerRow, d.mapping);
    return items.length ? <>상품 {num(items.length)}개{d.kind === 'stock' && ` · 재고 ${num(items.reduce((n, x) => n + (x.stock ?? 0), 0))}개`}</> : <span style={{ color: 'var(--red)' }}>옵션 ID가 있는 줄이 없어요</span>;
  }
  const r = collect(d.kind, [sourceOf(f)]);
  if (!r.days.length) return <span style={{ color: 'var(--red)' }}>{r.noDate ? '날짜를 읽지 못했어요. 「칸 맞추기」에서 날짜 칸을 골라 주세요' : '옵션 ID가 있는 줄이 없어요'}</span>;
  const rows = r.days.flatMap((x) => x.rows) as unknown as Record<string, number & string>[];
  const sum = (k: string) => rows.reduce((n, x) => n + (Number(x[k]) || 0), 0);
  const spread = d.mapping.date === undefined && f.from !== f.to;
  return (
    <>
      {r.days[0].date} ~ {r.days.at(-1)!.date} · {r.days.length}일 · 상품 {num(new Set(rows.map((x) => x.optionId)).size)}개 ·{' '}
      <b>{d.kind === 'sales' ? `매출 ${won(sum('gross'))}, 취소 ${won(sum('cancel'))}, 판매 ${num(sum('qty'))}개` : `광고비 ${won(sum('adSpend'))}, 전환매출 ${won(sum('adSales'))}, 키워드 ${num(new Set(r.days.flatMap((x) => x.keywords.map((k) => k.keyword))).size)}개`}</b>
      {r.skipped > 0 && <span className="text-muted-foreground"> · 합계처럼 옵션 ID가 없는 {num(r.skipped)}줄은 뺐어요</span>}
      {spread && <span className="mt-1 block" style={{ color: 'var(--amber)' }}>기간 합계라서 {dateList(f.from, f.to).length}일로 똑같이 나눠 넣어요. 하루씩 받은 파일이 더 정확해요.</span>}
    </>
  );
}

/* ─────────────── PC 자동 수집 ─────────────── */

function Collector({ ctx }: { ctx: Ctx }) {
  const { pc, demo } = ctx.data;
  const [busy, setBusy] = useState(false);
  const get = async () => {
    if (demo) return void toast.info('예시를 보는 중이에요. 「내 자료 보기」를 누른 뒤 받아 주세요');
    if (pc && !window.confirm('새로 받으면 전에 받은 프로그램은 더 이상 올리지 못해요. 새로 받을까요?')) return;
    setBusy(true);
    try {
      const res = await fetch('/coupang-collector/collect.mjs', { cache: 'no-store' });
      const code = await res.text();
      if (!res.ok || !code.includes('coupang/push')) throw new Error('로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요');
      const { pushKey } = await call<{ pushKey: string }>('/api/coupang/collector', {});
      // 윈도우 명령창은 파일 안의 한글을 깨뜨릴 수 있어 내용은 영문으로만 쓴다
      const bat = (cmd: string) =>
        strToU8(['@echo off', 'cd /d "%~dp0"', 'where node >nul 2>nul', 'if errorlevel 1 (', '  echo Node.js is required. Install it from https://nodejs.org and run this again.', '  pause', '  exit /b 1', ')', `node collect.mjs ${cmd}`, 'pause', ''].join('\r\n'));
      download(
        '새로이_쿠팡수집.zip',
        zipSync({
          '새로이_쿠팡수집': {
            'collect.mjs': strToU8(code),
            'config.json': strToU8(JSON.stringify({ dashboard: location.origin, pushKey }, null, 2)),
            '1_처음설정.bat': bat('setup'),
            '2_지금수집.bat': bat('run'),
            '3_자동수집켜기.bat': bat('auto-on'),
            '4_자동수집끄기.bat': bat('auto-off'),
          },
        }),
        'application/zip'
      );
      toast.success('받았어요. 압축을 풀고 「1_처음설정」부터 실행해 주세요');
      await ctx.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '받지 못했어요');
    }
    setBusy(false);
  };
  const at = pc?.at ? new Date(pc.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  const stale = pc?.at ? Date.now() - Date.parse(pc.at) > 26 * 3_600_000 : false;
  return (
    <Card
      title="PC 자동 수집"
      note="PC가 쿠팡 공식 연결로 주문과 재고를 받아 여기로 올려요"
      right={pc && (at ? <Tag tone={pc.ok ? (stale ? 'amber' : 'green') : 'red'}>{pc.ok ? (stale ? '하루 넘게 쉼' : '잘 되는 중') : '실패'}</Tag> : <Tag tone="neutral">아직 안 돌림</Tag>)}
    >
      {pc && at && <p className="mb-3 text-[12.5px]">마지막 {at} · {pc.note}</p>}
      <ol className="mb-3 list-decimal space-y-1.5 pl-5 text-[13px] text-muted-foreground">
        <li>아래에서 프로그램을 받아 PC에 압축을 풀어요.</li>
        <li>WING의 판매자정보 → 추가판매정보에서 OPEN API 키를 발급받아요. 「자체개발」을 고르고 PC의 IP를 적어요.</li>
        <li>「1_처음설정」에 키를 붙여 넣고, 「2_지금수집」으로 확인한 뒤 「3_자동수집켜기」를 눌러요.</li>
      </ol>
      <Btn tone={pc ? 'plain' : 'main'} onClick={get} disabled={busy}>{busy ? '만드는 중…' : pc ? '프로그램 새로 받기' : 'PC 수집 프로그램 받기'}</Btn>
      <ul className="mt-3 space-y-1 text-[12px] text-muted-foreground">
        <li>쿠팡 키와 구매자 정보는 PC에만 있고, 상품별 하루 합계만 올라와요.</li>
        <li>광고비는 쿠팡이 공식 연결로 주지 않아서 광고 보고서를 넣어야 해요.</li>
        <li>로켓그로스는 취소·쿠폰이 빠져 있어요. 판매 실적 파일을 넣은 날은 파일 숫자를 써요.</li>
      </ul>
    </Card>
  );
}
