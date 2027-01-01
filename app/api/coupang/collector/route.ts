import { randomBytes } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { denied, hashKey, NO_STORE } from '@/lib/coupang/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * POST /api/coupang/collector — PC 수집 프로그램에 넣을 새 열쇠를 만든다.
 * DB 에는 해시만 남기므로 여기서 한 번만 볼 수 있고, 새로 만들면 전에 받은 프로그램은 멈춘다.
 */
export async function POST(req: NextRequest) {
  const no = denied(req);
  if (no) return no;
  const pushKey = randomBytes(24).toString('hex');
  const data = { pushKeyHash: hashKey(pushKey), pushAt: null, pushOk: null, pushNote: '' };
  await prisma.coupangSetting.upsert({ where: { id: 'default' }, create: { id: 'default', ...data }, update: data });
  return NextResponse.json({ success: true, data: { pushKey } }, { headers: NO_STORE });
}
