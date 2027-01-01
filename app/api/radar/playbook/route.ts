import { NextResponse } from 'next/server';
import { getPlaybook } from '@/lib/radar/playbook';
import { getSmall } from '@/lib/radar/small';
import { routeViaPc } from '@/lib/radar/viaPc';
import { ON_WEB } from '@/lib/radar/webKey';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** 작은 채널 반복 반응 · 양산형 레이더 · 형식 신호 · 부활 후보 작품 — AI 없이 미리 계산한 것 */
export async function GET(req: Request) {
  if (ON_WEB) return routeViaPc('playbook', req);
  try {
    const [pb, small] = await Promise.all([getPlaybook(), getSmall().catch(() => null)]);
    return NextResponse.json({ ok: true, ...pb, small });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
