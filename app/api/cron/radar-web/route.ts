import { NextResponse } from 'next/server';
import { readSecret } from '@/lib/trends/cache';
import { snapshotCalls, webCall } from '@/lib/radar/webCalls';
import { ON_WEB, webKey } from '@/lib/radar/webKey';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const fail = (code: string, status: number, message?: string) => NextResponse.json({ success: false, error: { code, message } }, { status });

/** PC 의 서비스(web_relay.py)만 부른다. 인증은 /api/cron/radar 와 같다 */
async function denied(req: Request): Promise<boolean> {
  if (ON_WEB) return true;
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const keys = [await readSecret('RADAR_CRON_SECRET'), process.env.CRON_SECRET?.trim() || null].filter((k): k is string => !!k);
  return !keys.includes(given);
}

/** 웹에 미리 보내 둘 화면 목록 */
export async function GET(req: Request) {
  if (await denied(req)) return fail('UNAUTHORIZED', 401);
  return NextResponse.json({ success: true, data: snapshotCalls() });
}

/** 요청 하나를 PC 레이더로 처리 — { name, args } → 저장 칸 이름과 결과 */
export async function POST(req: Request) {
  if (await denied(req)) return fail('UNAUTHORIZED', 401);
  const b = (await req.json().catch(() => null)) as { name?: unknown; args?: unknown } | null;
  if (typeof b?.name !== 'string' || !Array.isArray(b.args)) return fail('BAD_BODY', 400);
  const fn = webCall(b.name);
  if (!fn) return fail('UNKNOWN_CALL', 404, '이 기능은 PC에서만 됩니다');
  try {
    return NextResponse.json({ success: true, data: { key: webKey(b.name, b.args), v: (await fn(...b.args)) ?? null } });
  } catch (e) {
    return fail('CALL_FAILED', 500, (e as Error).message.replace(/\s+/g, ' ').slice(0, 200));
  }
}
