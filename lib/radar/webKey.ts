/**
 * 웹(새로이 대시보드) ↔ PC 레이더 약속 — 어떤 화면 요청이 어느 저장 칸(TrendCache)에 들어가나.
 * 레이더 DB 는 PC 에만 있다. PC 가 결과를 `rw:<요청>:<조건>` 칸에 덮어쓰고, 웹은 그 칸만 읽는다.
 */
import { createHash } from 'crypto';

/** 웹은 true, PC 판은 false (PC 판만 이 값을 켜고 빌드한다) */
export const ON_WEB = process.env.NEXT_PUBLIC_RADAR_LOCAL !== '1';

/** PC 가 5분마다 찍는 「켜져 있음」 · 웹 화면이 열려 있음 · 웹이 PC 에 부탁하는 칸 */
export const ALIVE_KEY = 'rw:alive';
export const ACTIVE_KEY = 'rw:active';
export const ASK_PREFIX = 'rwq:';

/** 키 순서가 달라도 같은 조건이면 같은 글자가 되게 */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export function webKey(name: string, args: unknown[]): string {
  const a = [...args];
  while (a.length && a[a.length - 1] == null) a.pop();
  return `rw:${name}:${createHash('sha1').update(stable(a)).digest('hex').slice(0, 16)}`;
}

/** 주소의 물음표 뒤 → 조건 하나 (순서 무관) */
export const queryArgs = (req: Request): [Record<string, string>] => [Object.fromEntries(new URL(req.url).searchParams)];
