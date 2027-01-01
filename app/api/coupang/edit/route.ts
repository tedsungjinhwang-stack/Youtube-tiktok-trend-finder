import { NextRequest, NextResponse } from 'next/server';
import { zEdit } from '@/lib/coupang/schema';
import { denied, toDbDate } from '@/lib/coupang/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

const ok = () => NextResponse.json({ success: true });
const fail = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

/** POST /api/coupang/edit — 화면에서 직접 적는 것들 (원가·재고·별점·비용·사입·순위·기준값) */
export async function POST(req: NextRequest) {
  const no = denied(req);
  if (no) return no;
  const parsed = zEdit.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? '입력이 이상해요');
  const b = parsed.data;
  try {
    switch (b.op) {
      case 'settings': {
        const { op: _op, ...data } = b;
        await prisma.coupangSetting.upsert({ where: { id: 'default' }, create: { id: 'default', ...data }, update: data });
        return ok();
      }
      case 'product': {
        const { op: _op, optionId, ...data } = b;
        const row = { ...data, ...(data.stock !== undefined ? { stockAt: data.stock === null ? null : new Date() } : {}) };
        await prisma.coupangProduct.upsert({ where: { optionId }, create: { optionId, ...row }, update: row });
        return ok();
      }
      case 'productDelete': {
        const used = await prisma.coupangDaily.count({ where: { optionId: b.optionId } });
        if (used) return fail('판매·광고 기록이 있는 상품이라 지울 수 없어요. 「숨기기」를 써 주세요', 409);
        await prisma.$transaction([
          prisma.coupangRank.deleteMany({ where: { optionId: b.optionId } }),
          prisma.coupangProduct.deleteMany({ where: { optionId: b.optionId } }),
        ]);
        return ok();
      }
      case 'expense':
        await prisma.coupangExpense.create({
          data: { date: toDbDate(b.date), kind: b.kind, optionId: b.optionId, amount: b.amount, memo: b.memo },
        });
        return ok();
      case 'expenseDelete':
        await prisma.coupangExpense.deleteMany({ where: { id: b.id } });
        return ok();
      case 'purchase':
        await prisma.$transaction([
          prisma.coupangPurchase.create({
            data: { date: toDbDate(b.date), optionId: b.optionId, qty: b.qty, unitCost: b.unitCost, memo: b.memo },
          }),
          ...(b.setCost ? [prisma.coupangProduct.updateMany({ where: { optionId: b.optionId }, data: { unitCost: b.unitCost } })] : []),
        ]);
        return ok();
      case 'purchaseReceive':
        // 두 번 눌러도 재고가 두 번 늘지 않게, 입고 대기인 것만 바꾼 뒤에 더한다
        await prisma.$transaction(async (tx) => {
          const p = await tx.coupangPurchase.findUnique({ where: { id: b.id } });
          if (!p) return;
          const done = await tx.coupangPurchase.updateMany({
            where: { id: b.id, status: 'ORDERED' },
            data: { status: 'RECEIVED', receivedAt: new Date() },
          });
          if (done.count) {
            await tx.coupangProduct.updateMany({ where: { optionId: p.optionId, stock: { not: null } }, data: { stock: { increment: p.qty } } });
          }
        });
        return ok();
      case 'purchaseDelete':
        await prisma.coupangPurchase.deleteMany({ where: { id: b.id } });
        return ok();
      case 'rank': {
        const key = { date: toDbDate(b.date), optionId: b.optionId, keyword: b.keyword };
        await prisma.coupangRank.upsert({ where: { date_optionId_keyword: key }, create: { ...key, rank: b.rank }, update: { rank: b.rank } });
        return ok();
      }
      case 'rankDelete':
        await prisma.coupangRank.deleteMany({ where: { optionId: b.optionId, keyword: b.keyword } });
        return ok();
      case 'exclude': {
        const key = { optionId: b.optionId, keyword: b.keyword };
        if (b.on) await prisma.coupangExcluded.upsert({ where: { optionId_keyword: key }, create: key, update: {} });
        else await prisma.coupangExcluded.deleteMany({ where: key });
        return ok();
      }
    }
  } catch (e) {
    console.error('coupang edit', b.op, e);
    return fail('저장하지 못했어요', 500);
  }
}
