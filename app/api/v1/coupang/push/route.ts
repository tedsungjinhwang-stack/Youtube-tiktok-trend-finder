import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { zPush } from '@/lib/coupang/schema';
import { hashKey, NO_STORE, saveDays, saveItems } from '@/lib/coupang/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/v1/coupang/push — PC 수집 프로그램 전용. 쓰기만 되고 읽을 수 있는 것은 없다.
 * 열쇠는 대시보드에서 프로그램을 받을 때 만들어져 프로그램 파일에만 들어간다. DB 에는 해시만 있다.
 */
export async function POST(req: NextRequest) {
  const key = req.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{48})$/)?.[1];
  const setting = key ? await prisma.coupangSetting.findUnique({ where: { id: 'default' } }) : null;
  const expected = Buffer.from(setting?.pushKeyHash ?? '', 'hex');
  const given = Buffer.from(key ? hashKey(key) : '', 'hex');
  if (!key || expected.length !== 32 || !timingSafeEqual(expected, given)) {
    return NextResponse.json({ success: false, error: 'bad key' }, { status: 401, headers: NO_STORE });
  }
  const parsed = zPush.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return NextResponse.json({ success: false, error: `${i?.path.join('.')}: ${i?.message}` }, { status: 400, headers: NO_STORE });
  }
  const b = parsed.data;
  const mark = (pushOk: boolean, pushNote: string) =>
    prisma.coupangSetting.update({ where: { id: 'default' }, data: { pushAt: new Date(), pushOk, pushNote } });
  try {
    if (b.type === 'hello') return NextResponse.json({ success: true }, { headers: NO_STORE });
    if (b.type === 'error') {
      await mark(false, b.note);
      return NextResponse.json({ success: true }, { headers: NO_STORE });
    }
    const skipped = await saveDays('sales', b.sales, { source: 'pc', fileName: 'PC 수집' });
    await saveItems(b.items, { keepFee: true });
    await mark(true, b.note);
    return NextResponse.json({ success: true, skipped }, { headers: NO_STORE });
  } catch (e) {
    console.error('coupang push', e);
    return NextResponse.json({ success: false, error: 'save failed' }, { status: 500, headers: NO_STORE });
  }
}
