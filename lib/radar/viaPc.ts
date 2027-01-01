/**
 * 웹에서 꿀통레이더 화면을 그릴 때 — 여기서는 계산하지 않고 PC 가 보내 둔 결과를 읽는다 (2027-01-02).
 *  1) 저장 칸에 있으면 바로 (기본 화면은 PC 가 매시간 미리 보내 둔다)
 *  2) 없는 조건(다른 기간·검색어)이나 AI 분석·고치기 버튼은 PC 에 부탁하고 잠깐 기다린다
 *  3) PC 가 꺼져 있으면 마지막 저장본. 저장본도 없으면 안내
 */
import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ACTIVE_KEY, ALIVE_KEY, ASK_PREFIX, queryArgs, webKey } from './webKey';

const MIN = 60_000;
/** PC 가 매시간 새로 보내니 이보다 오래됐으면 다시 부탁한다 */
const FRESH = 75 * MIN;
/** PC 는 5분마다 살아 있다고 찍는다 */
const ALIVE = 12 * MIN;
const WAIT = 45_000;
/** 오래된 저장본이라도 있으면 이만큼만 기다리고 그걸 보여 준다 */
const WAIT_OLD = 8_000;

/** 화면에 그대로 보여 줄 말 — 배포판은 서버 오류 글을 숨기지만 digest 는 전달한다 */
function say(text: string): Error {
  return Object.assign(new Error(text), { digest: `PC:${text}` });
}
const OFF = 'PC가 꺼져 있어 이 조건은 볼 수 없습니다. 레이더 PC를 켠 뒤 다시 눌러 주세요';
const SLOW = 'PC 응답이 늦습니다. 잠시 뒤 다시 눌러 주세요';

const put = (key: string, payload: object) =>
  prisma.trendCache.upsert({ where: { key }, create: { key, payload }, update: { payload, fetchedAt: new Date() } });

/** 저장 칸 + PC 가 켜져 있나. 화면이 열려 있다고 알려 두면 PC 가 부탁을 더 자주 본다 */
async function look(key: string) {
  const rows = await prisma.trendCache.findMany({ where: { key: { in: [key, ALIVE_KEY, ACTIVE_KEY] } } });
  const at = (k: string) => rows.find((r) => r.key === k)?.fetchedAt.getTime() ?? 0;
  if (Date.now() - at(ACTIVE_KEY) > MIN) await put(ACTIVE_KEY, {}).catch(() => {});
  const hit = rows.find((r) => r.key === key);
  return { hit: hit ? { v: (hit.payload as { v: unknown }).v, at: hit.fetchedAt.getTime() } : null, alive: Date.now() - at(ALIVE_KEY) < ALIVE };
}

type Answer = { done?: boolean; error?: string; v?: unknown };

/** PC 에 부탁하고 답을 기다린다. 늦으면 null */
async function ask(name: string, args: unknown[], wait = WAIT): Promise<Answer | null> {
  const key = ASK_PREFIX + randomUUID();
  await put(key, JSON.parse(JSON.stringify({ name, args })));
  const until = Date.now() + wait;
  try {
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 600));
      const row = await prisma.trendCache.findUnique({ where: { key }, select: { payload: true } });
      const a = row?.payload as Answer | undefined;
      if (a?.done) return a;
    }
    return null;
  } finally {
    await prisma.trendCache.deleteMany({ where: { key } }).catch(() => {});
  }
}

/** 읽기. savedFirst = 저장본이 있으면 오래됐어도 기다리지 않는다 (첫 화면) */
export async function viaPc<T>(name: string, args: unknown[] = [], savedFirst = false): Promise<T> {
  const key = webKey(name, args);
  const { hit, alive } = await look(key);
  if (hit && (savedFirst || !alive || Date.now() - hit.at < FRESH)) return hit.v as T;
  if (!alive) throw say(OFF);
  const a = await ask(name, args, hit ? WAIT_OLD : WAIT);
  if (a?.error && !hit) throw say(a.error);
  if (a && !a.error) {
    const row = await prisma.trendCache.findUnique({ where: { key }, select: { payload: true } });
    if (row) return (row.payload as { v: T }).v;
  }
  if (hit) return hit.v as T;
  throw say(SLOW);
}

/** 고치기 — PC 에서 바꾸고, 그 내용이 들어간 저장 칸은 버려 다음에 새로 읽게 */
export async function changeViaPc<T>(name: string, args: unknown[], touches: string[]): Promise<T> {
  const { alive } = await look(ALIVE_KEY);
  if (!alive) throw say('PC가 꺼져 있어 지금은 할 수 없습니다. 레이더 PC를 켠 뒤 다시 눌러 주세요');
  const a = await ask(name, args);
  if (!a) throw say(SLOW);
  if (a.error) throw say(a.error);
  if (touches.length) await prisma.trendCache.deleteMany({ where: { OR: touches.map((t) => ({ key: { startsWith: `rw:${t}:` } })) } });
  return a.v as T;
}

const said = (e: unknown) => {
  const d = (e as { digest?: string }).digest;
  return d?.startsWith('PC:') ? d.slice(3) : '불러오지 못했습니다';
};

/** AI 분석 상태·결과 읽기 (GET) */
export async function routeViaPc(route: string, req: Request) {
  try {
    const d = await viaPc<Record<string, any>>(`get.${route}`, queryArgs(req));
    // 분석 도중 PC 가 꺼지면 「분석 중」이 영원히 남는다
    if (d?.job?.status === 'running' && Date.now() - new Date(d.job.startedAt).getTime() > 6 * MIN) {
      d.job = { ...d.job, status: 'error', error: '분석이 끝나지 않고 멈췄습니다. 다시 눌러 주세요' };
    }
    return NextResponse.json(d);
  } catch (e) {
    return NextResponse.json({ ok: false, error: said(e) }, { status: 503 });
  }
}

/** AI 분석 시작 (POST) — 분석은 PC 가 하고, 끝나면 읽기 칸에 결과를 넣는다 */
export async function startViaPc(route: string, req: Request) {
  try {
    return NextResponse.json(await changeViaPc<object>(`post.${route}`, queryArgs(req), []));
  } catch (e) {
    return NextResponse.json({ ok: false, error: said(e) }, { status: 503 });
  }
}

/** AI 채팅 — PC 가 답하는 동안 한 일(step)과 답을 칸에 이어 쓰고, 여기서는 새로 생긴 줄만 차례로 내보낸다 */
export async function* chatViaPc(body: unknown): AsyncGenerator<object> {
  const { alive } = await look(ALIVE_KEY);
  if (!alive) return yield { type: 'error', message: 'PC가 꺼져 있어 답할 수 없습니다. 레이더 PC를 켠 뒤 다시 물어 주세요' };
  const key = ASK_PREFIX + randomUUID();
  await put(key, { name: 'chat', args: [body] } as object);
  const t0 = Date.now();
  let sent = 0;
  try {
    while (Date.now() - t0 < 285_000) {
      await new Promise((r) => setTimeout(r, 900));
      const row = await prisma.trendCache.findUnique({ where: { key }, select: { payload: true } });
      const a = row?.payload as { events?: object[]; done?: boolean; error?: string } | undefined;
      for (const e of a?.events?.slice(sent) ?? []) yield e;
      sent = a?.events?.length ?? sent;
      if (a?.error) yield { type: 'error', message: a.error };
      if (a?.done) return;
      if (!a?.events && Date.now() - t0 > WAIT) break;
    }
    yield { type: 'error', message: SLOW };
  } finally {
    await prisma.trendCache.deleteMany({ where: { key } }).catch(() => {});
  }
}

/** 화면 위 안내용 — PC 가 꺼져 있으면 마지막으로 켜져 있던 때 */
export async function pcOffSince(): Promise<string | null> {
  const r = await prisma.trendCache.findUnique({ where: { key: ALIVE_KEY }, select: { fetchedAt: true } }).catch(() => null);
  return r && Date.now() - r.fetchedAt.getTime() > ALIVE ? r.fetchedAt.toISOString() : null;
}
