import { NextRequest, NextResponse } from 'next/server';
import { isDate } from '@/lib/coupang/calc';
import { denied, NO_STORE, toDbDate } from '@/lib/coupang/server';
import type { KeywordRow } from '@/lib/coupang/types';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** GET /api/coupang/keywords?from=&to= — 기간 안 키워드별 광고 실적, 광고비 큰 순 */
export async function GET(req: NextRequest) {
  const no = denied(req);
  if (no) return no;
  const from = req.nextUrl.searchParams.get('from');
  const to = req.nextUrl.searchParams.get('to');
  if (!isDate(from) || !isDate(to)) return NextResponse.json({ success: false, error: '기간을 골라 주세요' }, { status: 400 });
  try {
    const rows = await prisma.$queryRaw<KeywordRow[]>`
      SELECT k."optionId", k.keyword, SUM(k.clicks)::float8 AS clicks, SUM(k.impressions)::float8 AS impressions,
        SUM(k."adSpend")::float8 AS "adSpend", SUM(k."adSales")::float8 AS "adSales", BOOL_OR(x.keyword IS NOT NULL) AS excluded
      FROM "CoupangKeyword" k
      LEFT JOIN "CoupangExcluded" x ON x."optionId" = k."optionId" AND x.keyword = k.keyword
      WHERE k.date BETWEEN ${toDbDate(from)}::date AND ${toDbDate(to)}::date
      GROUP BY k."optionId", k.keyword
      ORDER BY SUM(k."adSpend") DESC LIMIT 3000`;
    return NextResponse.json({ success: true, data: rows }, { headers: NO_STORE });
  } catch (e) {
    console.error('coupang keywords', e);
    return NextResponse.json({ success: false, error: '키워드를 읽지 못했어요' }, { status: 500, headers: NO_STORE });
  }
}
