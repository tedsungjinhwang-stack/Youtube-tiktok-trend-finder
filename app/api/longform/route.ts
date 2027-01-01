import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { LF_HOME, ON_PC, readDay, readDetail, readIndex } from '@/lib/longform/store';

export const dynamic = 'force-dynamic';

const fail = (code: string, status: number) => NextResponse.json({ success: false, error: { code } }, { status });

/** ?channel=UC… 채널 하나의 기록 · ?day=YYYY-MM-DD 그날 결과 (없으면 가장 최근) */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const channel = q.get('channel');
  if (channel) {
    if (!/^UC[\w-]{22}$/.test(channel)) return fail('BAD_CHANNEL', 400);
    return NextResponse.json({ success: true, data: await readDetail(channel) }, { headers: { 'Cache-Control': 'private, max-age=600' } });
  }
  const index = await readIndex();
  if (!index) return fail('NOT_READY', 404);
  const want = q.get('day');
  const day = want && index.days.includes(want) ? want : index.latest;
  const data = await readDay(day);
  if (!data) return fail('NO_DAY', 404);
  // 지난 날짜는 바뀌지 않는다 → 브라우저가 들고 있게 해서 웹 데이터베이스에서 다시 읽지 않는다
  return NextResponse.json({ success: true, data: { index, data } }, { headers: { 'Cache-Control': `private, max-age=${day === index.latest ? 300 : 86400}` } });
}

const LIMITS: Record<string, [number, number]> = {
  mult: [1.5, 100],
  min_views: [0, 10_000_000],
  max_age: [1, 30],
  min_base: [0, 1_000_000],
  likes_per_1000: [0, 100],
  ch_ratio: [0.5, 1000],
  ch_min: [0, 10_000_000],
  ch_active: [1, 90],
  min_sec: [0, 900],
};

/** 급상승 기준 바꾸기 — PC 에서만. 저장하고 오늘 결과를 다시 계산해 웹으로도 보낸다 */
export async function POST(req: Request) {
  if (!ON_PC) return fail('PC_ONLY', 403);
  // 다른 사이트가 몰래 보낸 요청은 이 형식을 못 쓴다
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('BAD_TYPE', 415);
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail('BAD_BODY', 400);
  const next: Record<string, number> = {};
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) {
    const v = Number(body[k]);
    if (!Number.isFinite(v) || v < lo || v > hi) return fail('BAD_VALUE', 400);
    next[k] = v;
  }
  await fs.writeFile(path.join(LF_HOME, 'settings.json'), JSON.stringify(next, null, 1), 'utf8');
  const code = await new Promise<number>((done) => {
    const p = spawn('python', ['-X', 'utf8', path.join(LF_HOME, 'lf.py'), 'recompute'], { windowsHide: true, stdio: 'ignore', env: { ...process.env, NODE_OPTIONS: '' } });
    p.on('exit', (c) => done(c ?? 1));
    p.on('error', () => done(1));
  });
  return code === 0 ? NextResponse.json({ success: true }) : fail('COMPUTE_FAILED', 500);
}
