import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { jobState, startJob } from '@/lib/radar/jobs';
import { getTrend, refreshTrend, savePackChoice } from '@/lib/mychannels/trend';

export const dynamic = 'force-dynamic';
// 비교 채널 200곳 안팎을 새로 재는 데 30초~1분 — 백그라운드(waitUntil)로 이어서 돈다
export const maxDuration = 300;
const JOB = 'my-trend';

/** 저장된 진단 · 지금 재는 중인가. ?packs=1 이면 고를 수 있는 채널팩 이름도 */
export async function GET(req: Request) {
  const withPacks = new URL(req.url).searchParams.has('packs');
  const [trend, job, packs] = await Promise.all([
    getTrend(),
    jobState(JOB),
    withPacks
      ? prisma.folder.findMany({ where: { channels: { some: { isActive: true } } }, select: { name: true }, orderBy: { name: 'asc' } })
      : null,
  ]);
  return NextResponse.json({ ok: true, trend, job, ...(packs ? { packs: packs.map((p) => p.name).filter((n) => !n.startsWith('__')) } : {}) });
}

/** 지금 다시 재기 (YouTube 할당량만 씀). 본문에 {id, packs} 가 있으면 그 채널의 비교 팩을 먼저 저장 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { id?: unknown; packs?: unknown } | null;
  if (body?.id !== undefined) {
    if (typeof body.id !== 'string' || !Array.isArray(body.packs)) return NextResponse.json({ ok: false, error: '비교 팩을 저장하지 못했습니다' }, { status: 400 });
    await savePackChoice(body.id, body.packs.filter((p): p is string => typeof p === 'string'));
  }
  return NextResponse.json({ ok: true, ...(await startJob(JOB, refreshTrend)) });
}
