/** 쿠팡 탭 서버 쪽 — 로그인 확인, 저장, 집계 */
import { createHash } from 'crypto';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { isoToKstLocal, kstTodayDate } from '@/lib/kst';
import { addDays, VAT } from './calc';
import type { AdsRow, Day, ItemRow, SalesRow } from './reports';
import { DEFAULT_SETTINGS, type DailyRow, type MonthRow, type OptionRow, type Settings, type Summary } from './types';

/**
 * 매출 자료라 로그인한 브라우저만 읽고 쓴다.
 * 미들웨어도 /api/coupang 을 막지만, 미들웨어 예외가 바뀌어도 새지 않게 여기서 한 번 더 본다.
 */
export function denied(req: NextRequest): NextResponse | null {
  const pw = process.env.SITE_PASSWORD;
  const ok = pw ? req.cookies.get('tf_site_auth_v2')?.value === pw : process.env.NODE_ENV !== 'production';
  return ok ? null : NextResponse.json({ success: false, error: '로그인이 필요해요' }, { status: 401 });
}

export const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' } as const;
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');
export const toDbDate = (d: string) => new Date(`${d}T00:00:00Z`);
const fromDb = (d: Date) => d.toISOString().slice(0, 10);

export async function getSettings(): Promise<Settings> {
  const s = await prisma.coupangSetting.findUnique({ where: { id: 'default' } });
  if (!s) return DEFAULT_SETTINGS;
  return { feeRate: s.feeRate, payoutRate: s.payoutRate, targetRoas: s.targetRoas, reorderDays: s.reorderDays, adVat: s.adVat };
}

/* ─────────────── 저장 ─────────────── */

/** 키워드 실적은 줄 수가 많아서 이만큼만 남긴다 */
const KEYWORD_DAYS = 62;

/**
 * 하루씩 통째로 바꿔 넣는다. 판매 파일은 판매 칸만, 광고 파일은 광고 칸만 건드린다.
 * 돌려주는 값은 PC 수집이 건너뛴 날짜(이미 파일로 확정된 날).
 */
export async function saveDays(kind: 'sales' | 'ads', days: Day[], from: { source: 'file' | 'pc'; fileName: string }): Promise<string[]> {
  const skipped: string[] = [];
  let todo = days;
  if (from.source === 'pc' && days.length) {
    const files = await prisma.coupangImport.findMany({
      where: { kind, source: 'file', date: { in: days.map((d) => toDbDate(d.date)) } },
    });
    // 그날이 끝나기 전에 올린 파일은 반쪽짜리라 PC 수집이 이어서 채운다
    const fixed = new Set(files.filter((f) => isoToKstLocal(f.createdAt).slice(0, 10) > fromDb(f.date)).map((f) => fromDb(f.date)));
    todo = days.filter((d) => !fixed.has(d.date));
    skipped.push(...days.filter((d) => fixed.has(d.date)).map((d) => d.date));
  }

  for (const day of todo) {
    const date = toDbDate(day.date);
    const rows = JSON.stringify(day.rows);
    const jobs: Prisma.PrismaPromise<unknown>[] = [];
    if (kind === 'sales') {
      jobs.push(
        prisma.$executeRaw`UPDATE "CoupangDaily" SET qty=0, "cancelQty"=0, gross=0, cancel=0, coupon=0 WHERE date=${date}::date`,
        prisma.$executeRaw`
          INSERT INTO "CoupangDaily" (date, "optionId", qty, "cancelQty", gross, cancel, coupon)
          SELECT ${date}::date, x."optionId", x.qty, x."cancelQty", x.gross, x.cancel, x.coupon
          FROM jsonb_to_recordset(${rows}::jsonb) AS x("optionId" text, qty int, "cancelQty" int, gross int, cancel int, coupon int)
          ON CONFLICT (date, "optionId") DO UPDATE SET qty=EXCLUDED.qty, "cancelQty"=EXCLUDED."cancelQty",
            gross=EXCLUDED.gross, cancel=EXCLUDED.cancel, coupon=EXCLUDED.coupon`
      );
    } else {
      jobs.push(
        prisma.$executeRaw`UPDATE "CoupangDaily" SET "adSpend"=0, "adSales"=0, clicks=0, impressions=0 WHERE date=${date}::date`,
        prisma.$executeRaw`
          INSERT INTO "CoupangDaily" (date, "optionId", "adSpend", "adSales", clicks, impressions)
          SELECT ${date}::date, x."optionId", x."adSpend", x."adSales", x.clicks, x.impressions
          FROM jsonb_to_recordset(${rows}::jsonb) AS x("optionId" text, "adSpend" int, "adSales" int, clicks int, impressions int)
          ON CONFLICT (date, "optionId") DO UPDATE SET "adSpend"=EXCLUDED."adSpend", "adSales"=EXCLUDED."adSales",
            clicks=EXCLUDED.clicks, impressions=EXCLUDED.impressions`,
        prisma.$executeRaw`DELETE FROM "CoupangKeyword" WHERE date=${date}::date`,
        prisma.$executeRaw`
          INSERT INTO "CoupangKeyword" (date, "optionId", keyword, impressions, clicks, "adSpend", "adSales")
          SELECT ${date}::date, x."optionId", x.keyword, x.impressions, x.clicks, x."adSpend", x."adSales"
          FROM jsonb_to_recordset(${JSON.stringify(day.keywords)}::jsonb)
            AS x("optionId" text, keyword text, impressions int, clicks int, "adSpend" int, "adSales" int)`
      );
    }
    jobs.push(
      prisma.$executeRaw`DELETE FROM "CoupangDaily" WHERE date=${date}::date AND qty=0 AND "cancelQty"=0 AND gross=0 AND cancel=0
        AND coupon=0 AND "adSpend"=0 AND "adSales"=0 AND clicks=0 AND impressions=0`,
      prisma.coupangImport.upsert({
        where: { kind_date: { kind, date } },
        create: { kind, date, rows: day.rows.length, fileName: from.fileName, source: from.source },
        update: { rows: day.rows.length, fileName: from.fileName, source: from.source, createdAt: new Date() },
      })
    );
    await prisma.$transaction(jobs);
  }

  if (kind === 'ads') {
    const cut = toDbDate(addDays(kstTodayDate(), -KEYWORD_DAYS));
    await prisma.coupangKeyword.deleteMany({ where: { date: { lt: cut } } });
  }
  const names = new Map<string, SalesRow | AdsRow>();
  for (const d of todo) for (const r of d.rows) if (!names.get(r.optionId)?.productName) names.set(r.optionId, r);
  await saveItems([...names.values()].map((r) => ({ optionId: r.optionId, productName: r.productName, optionName: r.optionName })));
  return skipped;
}

/**
 * 상품 정보 채우기. 파일에 없는 칸(undefined)과 빈 이름은 기존 값을 지킨다.
 * keepFee: 이미 적어 둔 수수료율은 바꾸지 않는다 (PC 수집이 채워 줄 때).
 */
export async function saveItems(items: ItemRow[], opts: { keepFee?: boolean } = {}): Promise<number> {
  if (!items.length) return 0;
  const keepFee = opts.keepFee ?? false;
  return prisma.$executeRaw`
    INSERT INTO "CoupangProduct" AS p ("optionId", "productName", "optionName", "unitCost", logistics, "feeRate", stock, "stockAt", "updatedAt")
    SELECT x."optionId", COALESCE(x."productName", ''), COALESCE(x."optionName", ''), COALESCE(x."unitCost", 0), COALESCE(x.logistics, 0),
      x."feeRate", x.stock, CASE WHEN x.stock IS NULL THEN NULL ELSE now() END, now()
    FROM jsonb_to_recordset(${JSON.stringify(items)}::jsonb)
      AS x("optionId" text, "productName" text, "optionName" text, "unitCost" int, logistics int, "feeRate" float8, stock int)
    ON CONFLICT ("optionId") DO UPDATE SET
      "productName" = COALESCE(NULLIF(EXCLUDED."productName", ''), p."productName"),
      "optionName"  = COALESCE(NULLIF(EXCLUDED."optionName", ''), p."optionName"),
      "unitCost"    = CASE WHEN EXCLUDED."unitCost" > 0 THEN EXCLUDED."unitCost" ELSE p."unitCost" END,
      logistics     = CASE WHEN EXCLUDED.logistics > 0 THEN EXCLUDED.logistics ELSE p.logistics END,
      "feeRate"     = CASE WHEN ${keepFee} THEN COALESCE(p."feeRate", EXCLUDED."feeRate") ELSE COALESCE(EXCLUDED."feeRate", p."feeRate") END,
      stock         = COALESCE(EXCLUDED.stock, p.stock),
      "stockAt"     = CASE WHEN EXCLUDED.stock IS NULL THEN p."stockAt" ELSE now() END,
      "updatedAt"   = now()`;
}

/* ─────────────── 집계 ─────────────── */

/**
 * 합계 칸. 수수료는 쿠폰을 빼기 전 금액에 붙는다(쿠팡 정산 기준) — calc.ts 의 feeOf 와 같은 식.
 * 정수 합이 커질 수 있어 float8 로 받는다.
 */
const sums = (fee: number) => Prisma.sql`
  SUM(d.qty)::float8 AS qty, SUM(d."cancelQty")::float8 AS "cancelQty", SUM(d.gross)::float8 AS gross,
  SUM(d.cancel)::float8 AS cancel, SUM(d.coupon)::float8 AS coupon, SUM(d."adSpend")::float8 AS "adSpend",
  SUM(d."adSales")::float8 AS "adSales", SUM(d.clicks)::float8 AS clicks, SUM(d.impressions)::float8 AS impressions,
  COALESCE(SUM((d.gross - d.cancel) * COALESCE(p."feeRate", ${fee}::float8) * ${VAT}::float8 / 100), 0)::float8 AS fee,
  COALESCE(SUM((d.qty - d."cancelQty") * p.logistics), 0)::float8 AS logistics,
  COALESCE(SUM((d.qty - d."cancelQty") * p."unitCost"), 0)::float8 AS cogs`;
const JOINED = Prisma.sql`FROM "CoupangDaily" d LEFT JOIN "CoupangProduct" p ON p."optionId" = d."optionId"`;

type Sums = Omit<OptionRow, 'optionId' | 'expense' | 'expenseCoupon'>;

/** 최근 30일 평균으로 재고를 본다 */
export const RECENT_DAYS = 30;

export async function getSummary(from: string, to: string): Promise<Summary> {
  const settings = await getSettings();
  const fee = settings.feeRate;
  const bounds = await prisma.$queryRaw<{ first: Date | null; last: Date | null }[]>`
    SELECT MIN(date) AS first, MAX(date) AS last FROM "CoupangImport"`;
  const lastDate = bounds[0]?.last ? fromDb(bounds[0].last) : null;
  // 하루만 골라도 흐름은 보이게, 추이는 최소 30일을 준다
  const trendFrom = [from, addDays(to, -29)].sort()[0];
  // 오늘은 아직 덜 팔린 하루라 평균에 넣지 않는다
  const yesterday = addDays(kstTodayDate(), -1);
  const recentTo = [lastDate ?? yesterday, yesterday].sort()[0];
  const recentFrom = addDays(recentTo, -(RECENT_DAYS - 1));
  const range = Prisma.sql`d.date BETWEEN ${toDbDate(from)}::date AND ${toDbDate(to)}::date`;

  const [daily, options, months, imports, recent, recentImports, products, expenses, dayCost, monthCost, purchases, ranks, push] = await Promise.all([
    prisma.$queryRaw<(Sums & { date: Date })[]>`SELECT d.date, ${sums(fee)} ${JOINED}
      WHERE d.date BETWEEN ${toDbDate(trendFrom)}::date AND ${toDbDate(to)}::date GROUP BY d.date ORDER BY d.date`,
    prisma.$queryRaw<(Sums & { optionId: string })[]>`SELECT d."optionId", ${sums(fee)} ${JOINED} WHERE ${range} GROUP BY d."optionId"`,
    prisma.$queryRaw<(Sums & { month: string })[]>`SELECT to_char(d.date, 'YYYY-MM') AS month, ${sums(fee)} ${JOINED} GROUP BY 1 ORDER BY 1 DESC LIMIT 24`,
    prisma.coupangImport.findMany({ where: { date: { gte: toDbDate(trendFrom), lte: toDbDate(to) } }, orderBy: { date: 'asc' } }),
    prisma.$queryRaw<{ optionId: string; qty: number; qty7: number; since: number }[]>`
      SELECT d."optionId",
        COALESCE(SUM(d.qty - d."cancelQty") FILTER (WHERE d.date >= ${toDbDate(recentFrom)}::date), 0)::float8 AS qty,
        COALESCE(SUM(d.qty - d."cancelQty") FILTER (WHERE d.date >= ${toDbDate(addDays(recentTo, -6))}::date), 0)::float8 AS qty7,
        COALESCE(SUM(d.qty - d."cancelQty") FILTER (WHERE d.date > (p."stockAt" + interval '9 hours')::date), 0)::float8 AS since
      ${JOINED} WHERE d.date >= LEAST(${toDbDate(recentFrom)}::date, (p."stockAt" + interval '9 hours')::date) GROUP BY d."optionId"`,
    prisma.coupangImport.count({ where: { kind: 'sales', date: { gte: toDbDate(recentFrom), lte: toDbDate(recentTo) } } }),
    prisma.coupangProduct.findMany({ orderBy: { productName: 'asc' } }),
    prisma.coupangExpense.findMany({ where: { date: { gte: toDbDate(from), lte: toDbDate(to) } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 3000 }),
    prisma.$queryRaw<{ date: Date; coupon: number; other: number }[]>`
      SELECT date, COALESCE(SUM(amount) FILTER (WHERE kind = '쿠폰'), 0)::float8 AS coupon, COALESCE(SUM(amount) FILTER (WHERE kind <> '쿠폰'), 0)::float8 AS other
      FROM "CoupangExpense" WHERE date BETWEEN ${toDbDate(trendFrom)}::date AND ${toDbDate(to)}::date GROUP BY date`,
    prisma.$queryRaw<{ month: string; coupon: number; other: number }[]>`
      SELECT to_char(date, 'YYYY-MM') AS month, COALESCE(SUM(amount) FILTER (WHERE kind = '쿠폰'), 0)::float8 AS coupon,
        COALESCE(SUM(amount) FILTER (WHERE kind <> '쿠폰'), 0)::float8 AS other FROM "CoupangExpense" GROUP BY 1`,
    prisma.coupangPurchase.findMany({ orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 500 }),
    prisma.coupangRank.findMany({ where: { date: { gte: toDbDate(addDays(kstTodayDate(), -90)) } }, orderBy: { date: 'asc' } }),
    prisma.coupangSetting.findUnique({ where: { id: 'default' } }),
  ]);

  const costOfDay = new Map(dayCost.map((c) => [fromDb(c.date), c]));
  const costOfMonth = new Map(monthCost.map((c) => [c.month, c]));
  const costOfOption = new Map<string, { coupon: number; other: number }>();
  for (const e of expenses) {
    if (!e.optionId) continue;
    const c = costOfOption.get(e.optionId) ?? { coupon: 0, other: 0 };
    c[e.kind === '쿠폰' ? 'coupon' : 'other'] += e.amount;
    costOfOption.set(e.optionId, c);
  }
  const dailyRows: DailyRow[] = daily.map((d) => ({ ...d, date: fromDb(d.date), expense: 0, expenseCoupon: 0 }));
  // 판매가 없던 날의 비용도 빠지면 안 된다
  for (const [date, c] of costOfDay) {
    const row = dailyRows.find((d) => d.date === date);
    if (row) Object.assign(row, { expense: c.other, expenseCoupon: c.coupon });
    else dailyRows.push({ ...ZERO, date, expense: c.other, expenseCoupon: c.coupon });
  }
  dailyRows.sort((a, b) => a.date.localeCompare(b.date));
  const optionRows: OptionRow[] = options.map((o) => ({ ...o, expense: 0, expenseCoupon: 0 }));
  for (const [optionId, c] of costOfOption) {
    const row = optionRows.find((o) => o.optionId === optionId);
    if (row) Object.assign(row, { expense: c.other, expenseCoupon: c.coupon });
    else optionRows.push({ ...ZERO, optionId, expense: c.other, expenseCoupon: c.coupon });
  }
  const monthRows: MonthRow[] = months.map((m) => ({
    ...m,
    expense: costOfMonth.get(m.month)?.other ?? 0,
    expenseCoupon: costOfMonth.get(m.month)?.coupon ?? 0,
  }));

  return {
    settings,
    range: { from, to },
    firstDate: bounds[0]?.first ? fromDb(bounds[0].first) : null,
    lastDate,
    salesDates: imports.filter((i) => i.kind === 'sales').map((i) => fromDb(i.date)),
    adDates: imports.filter((i) => i.kind === 'ads').map((i) => fromDb(i.date)),
    daily: dailyRows,
    options: optionRows,
    months: monthRows,
    products: products.map((p) => ({
      optionId: p.optionId,
      productName: p.productName,
      optionName: p.optionName,
      unitCost: p.unitCost,
      logistics: p.logistics,
      feeRate: p.feeRate,
      stock: p.stock,
      stockAt: p.stockAt?.toISOString() ?? null,
      targetRoas: p.targetRoas,
      stars: p.stars,
      hidden: p.hidden,
    })),
    recent,
    recentDays: recentImports,
    expenses: expenses.map((e) => ({ id: e.id, date: fromDb(e.date), kind: e.kind, optionId: e.optionId, amount: e.amount, memo: e.memo })),
    purchases: purchases.map((p) => ({
      id: p.id,
      date: fromDb(p.date),
      optionId: p.optionId,
      qty: p.qty,
      unitCost: p.unitCost,
      status: p.status === 'RECEIVED' ? 'RECEIVED' : 'ORDERED',
      memo: p.memo,
    })),
    ranks: ranks.map((r) => ({ date: fromDb(r.date), optionId: r.optionId, keyword: r.keyword, rank: r.rank })),
    pc: push?.pushKeyHash ? { at: push.pushAt?.toISOString() ?? null, ok: push.pushOk, note: push.pushNote } : null,
  };
}

const ZERO: Sums = { qty: 0, cancelQty: 0, gross: 0, cancel: 0, coupon: 0, adSpend: 0, adSales: 0, clicks: 0, impressions: 0, fee: 0, logistics: 0, cogs: 0 };
