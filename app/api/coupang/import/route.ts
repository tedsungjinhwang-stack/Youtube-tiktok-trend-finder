import { NextRequest, NextResponse } from 'next/server';
import { zImport } from '@/lib/coupang/schema';
import { denied, saveDays, saveItems } from '@/lib/coupang/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** POST /api/coupang/import — 브라우저가 읽은 파일 내용을 날짜별로 저장 (같은 날짜는 통째로 바뀐다) */
export async function POST(req: NextRequest) {
  const no = denied(req);
  if (no) return no;
  const parsed = zImport.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? '파일 내용이 이상해요' }, { status: 400 });
  }
  try {
    const b = parsed.data;
    if (b.kind === 'items') return NextResponse.json({ success: true, data: { items: await saveItems(b.items) } });
    await saveDays(b.kind, b.days, { source: 'file', fileName: b.fileName });
    return NextResponse.json({ success: true, data: { days: b.days.length } });
  } catch (e) {
    console.error('coupang import', e);
    return NextResponse.json({ success: false, error: '저장하지 못했어요. 잠시 뒤 다시 올려 주세요' }, { status: 500 });
  }
}
