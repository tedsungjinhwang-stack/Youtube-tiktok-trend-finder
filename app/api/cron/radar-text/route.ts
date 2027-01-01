import { NextResponse } from 'next/server';
import { readSecret } from '@/lib/trends/cache';
import { buildRadarText } from '@/lib/radar/webText';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** 웹에 보낼 꿀통레이더 글자판 만들기 — PC 서비스가 매시간 14분에 부른다. 인증은 /api/cron/radar 와 같다 */
export async function GET(req: Request) {
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const keys = [await readSecret('RADAR_CRON_SECRET'), process.env.CRON_SECRET?.trim() || null].filter((k): k is string => !!k);
  if (!keys.length || !keys.includes(given)) {
    return NextResponse.json({ success: false, error: { code: 'UNAUTHORIZED' } }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, data: await buildRadarText() });
  } catch (e) {
    return NextResponse.json({ success: false, error: { code: 'TEXT_FAILED', message: (e as Error).message.slice(0, 200) } }, { status: 500 });
  }
}
