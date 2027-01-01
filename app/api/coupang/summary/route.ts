import { NextRequest, NextResponse } from 'next/server';
import { addDays, daysBetween, isDate } from '@/lib/coupang/calc';
import { denied, getSummary, NO_STORE } from '@/lib/coupang/server';
import { prisma } from '@/lib/db';
import { kstTodayDate } from '@/lib/kst';

export const dynamic = 'force-dynamic';

/** GET /api/coupang/summary?from=&to= — 없으면 자료가 있는 마지막 30일(어제까지) */
export async function GET(req: NextRequest) {
  const no = denied(req);
  if (no) return no;
  try {
    const q = req.nextUrl.searchParams;
    let from = q.get('from');
    let to = q.get('to');
    if (!isDate(from) || !isDate(to)) {
      const last = await prisma.coupangImport.aggregate({ _max: { date: true } });
      // 오늘은 아직 끝나지 않아 평균을 흐린다. 기본은 어제까지
      const yesterday = addDays(kstTodayDate(), -1);
      to = [last._max.date?.toISOString().slice(0, 10) ?? yesterday, yesterday].sort()[0];
      from = addDays(to, -29);
    }
    const days = daysBetween(from, to);
    if (days < 1 || days > 1100) {
      return NextResponse.json({ success: false, error: '기간을 다시 골라 주세요' }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json({ success: true, data: await getSummary(from, to) }, { headers: NO_STORE });
  } catch (e) {
    console.error('coupang summary', e);
    return NextResponse.json({ success: false, error: '자료를 읽지 못했어요' }, { status: 500, headers: NO_STORE });
  }
}
