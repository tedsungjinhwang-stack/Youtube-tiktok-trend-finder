import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * 화면 오류 기록 — 브라우저에서 화면을 그리다 난 오류(「Application error: a client-side exception」)를 남긴다.
 * 콘솔을 열지 않아도 어떤 오류였는지 DB(TrendCache 'client-errors')에서 볼 수 있게. 최근 30개만.
 * 사이트 비밀번호(middleware) 뒤에 있다.
 */
const KEY = 'client-errors';

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return Response.json({ ok: false }, { status: 400 });
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : null);
  const item = {
    at: new Date().toISOString(),
    path: s(b.path, 300),
    message: s(b.message, 1000),
    stack: s(b.stack, 4000),
    componentStack: s(b.componentStack, 3000),
    digest: s(b.digest, 100),
    ua: s(req.headers.get('user-agent'), 200),
  };
  const row = await prisma.trendCache.findUnique({ where: { key: KEY } }).catch(() => null);
  const items = [item, ...(((row?.payload as { items?: unknown[] } | null)?.items ?? []) as unknown[])].slice(0, 30);
  const payload = { items } as object;
  await prisma.trendCache
    .upsert({ where: { key: KEY }, create: { key: KEY, payload }, update: { payload, fetchedAt: new Date() } })
    .catch(() => {});
  return Response.json({ ok: true });
}
