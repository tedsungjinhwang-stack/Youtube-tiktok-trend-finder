import { NextResponse } from 'next/server';
import { hasClaudeKey, NoClaudeKeyError } from '@/lib/radar/claude';
import { jobState, startJob } from '@/lib/radar/jobs';
import { generateRemix, isVideoId, lastRemix } from '@/lib/radar/remix';
import { routeViaPc, startViaPc } from '@/lib/radar/viaPc';
import { ON_WEB } from '@/lib/radar/webKey';

export const dynamic = 'force-dynamic';
// Claude 가 20초~1분 — 백그라운드(waitUntil)로 이어서 돈다
export const maxDuration = 300;

const idOf = (req: Request) => {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  return isVideoId(id) ? id : null;
};
const bad = () => NextResponse.json({ ok: false, error: '영상 id 가 맞지 않습니다' }, { status: 400 });

/** 이 영상의 저장된 기획 · 지금 만드는 중인가 */
export async function GET(req: Request) {
  if (ON_WEB) return routeViaPc('remix', req);
  const id = idOf(req);
  if (!id) return bad();
  const [remix, job, hasKey] = await Promise.all([lastRemix(id), jobState(`remix:${id}`), hasClaudeKey()]);
  return NextResponse.json({ ok: true, remix, job, hasKey });
}

/** 새 기획 3개 만들기 시작 (호출마다 Claude 비용) — 바로 돌려주고, 화면이 GET 으로 끝났는지 묻는다 */
export async function POST(req: Request) {
  if (ON_WEB) return startViaPc('remix', req);
  const id = idOf(req);
  if (!id) return bad();
  if (!(await hasClaudeKey())) return NextResponse.json({ ok: false, error: new NoClaudeKeyError().message }, { status: 400 });
  return NextResponse.json({ ok: true, ...(await startJob(`remix:${id}`, () => generateRemix(id))) });
}
