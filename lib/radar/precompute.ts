/**
 * 무거운 집계 미리 계산 — 화면·AI 분석이 기다리지 않게 6시간마다 차례로 한 번씩 (터진 영상은 매시간 수집 직후).
 *
 * 플레이북(양산형·형식·부활·템플릿) · 기회판(한국어/전체) · 종합 분석 자료 · 황금키워드는 각각 작은 DB 에서 수십 초~2분이라,
 * 화면을 열거나 「다시 분석」을 누를 때 계산하면 서로 겹쳐 2분 한도(statement timeout)에 걸렸다 (11/10 종합 분석 실패).
 * 읽는 쪽은 저장해 둔 걸 8시간까지 쓰고, 여기서 force 로 새로 계산한다. 수집기가 쉬는 시간(1·7·13·19시 10분 UTC)에 pg_cron 이 부른다.
 * (2시간마다 하던 것을 11/10 6시간으로 — 한 번에 디스크를 수백 MB 읽어 Supabase 디스크 IO 한도를 빨리 썼다)
 */

import { prisma } from '@/lib/db';
import { getPlaybook } from './playbook';
import { categoryOutlook } from './outlook';
import { getBriefInput } from './brief';
import { refreshGolden } from './tabs';
import { refreshHotList } from './hotList';
import { refreshChannelLang } from './lang';
import { refreshSources } from './sources';
import { getSmall } from './small';
import { getPersons } from './persons';
import { refreshTrend, TREND_KEY } from '@/lib/mychannels/trend';

/** 저장본(key)이 이 시간보다 오래됐나 */
async function older(key: string, hours: number): Promise<boolean> {
  const last = await prisma.trendCache.findUnique({ where: { key }, select: { fetchedAt: true } }).catch(() => null);
  return !last || Date.now() - last.fetchedAt.getTime() >= hours * 3_600_000;
}

/** 마지막으로 한 지 20시간 넘었을 때만 */
async function onceADay(key: string, fn: () => Promise<unknown>): Promise<unknown> {
  if (!(await older(key, 20))) return null;
  const r = await fn();
  await prisma.trendCache.upsert({ where: { key }, create: { key, payload: { r: Number(r) || 0 } }, update: { payload: { r: Number(r) || 0 }, fetchedAt: new Date() } }).catch(() => {});
  return r;
}

export type PrecomputeReport = { ms: number; done: { name: string; ms: number }[]; skipped: string[]; errors: string[] };

/** only='hot' — 매시간 수집 직후(9분)에는 터진 영상, 5시간마다 작은 채널 반복 반응 · 인물선점, 하루 한 번 내 채널 하락 진단 (6시간 작업은 이미 시간이 꽉 차 있다). only='sources' — 원본 채널 레이더만 (손으로 바로 채울 때). 그 밖(6시간마다)에는 나머지 무거운 집계 */
export async function runPrecompute(o: { deadline: number; only?: 'hot' | 'sources' }): Promise<PrecomputeReport> {
  const t0 = Date.now();
  const out: PrecomputeReport = { ms: 0, done: [], skipped: [], errors: [] };
  // 순서: 종합 분석 자료가 기회판·플레이북을 쓰니 그 둘을 먼저 (그러면 자료 모으기는 저장본을 읽는다)
  const all: [string, () => Promise<unknown>][] = [
    // 채널 한국어 판별은 하루 한 번 (기회판·터진 영상이 쓴다)
    ['channel-lang', () => onceADay('radar:channel-lang', refreshChannelLang)],
    // 가벼운 것(각 10초 안팎)을 먼저 — 무거운 셋(플레이북 · 기회판 · 종합 분석 자료)이 길어지면 뒤에 둔 게
    // 시간이 모자라 매번 건너뛰어졌다 (11/15 뒤로 원본 순위 · 황금키워드가 안 바뀜)
    // 원본 채널 레이더 (스케치 원본 · 유튜브 예능 — 짜깁기 채널이 어느 원본을 잘라 올리나)
    ['sources', () => refreshSources()],
    ['golden', () => refreshGolden()],
    ['playbook', () => getPlaybook({ force: true })],
    // 한국어·전체를 한 번에 (같은 집계)
    ['outlook', () => categoryOutlook({ force: true })],
    // 위 둘의 저장본을 읽으니 마지막에
    ['brief-input', () => getBriefInput({ force: true })],
  ];
  // 1·7·13·19시(UTC)는 1분 뒤에 6시간 작업이 시작한다 — 작은 DB 에서 겹치지 않게 곁들인 계산은 다음 시간으로 미룬다
  const busyHour = new Date().getUTCHours() % 6 === 1;
  const extra: [string, () => Promise<unknown>][] = busyHour
    ? []
    : [
        ['small', async () => (await older('radar:small:v1', 5)) && getSmall({ force: true })],
        ['persons', async () => (await older('radar:persons:v1', 5)) && getPersons({ force: true })],
        // 내 채널 하락 진단 — 하루 한 번 (YouTube API 만 쓴다)
        ['my-trend', async () => (await older(TREND_KEY, 20)) && refreshTrend()],
      ];
  const steps: [string, () => Promise<unknown>][] =
    o.only === 'hot'
      ? [
          ['hot', () => refreshHotList()],
          ...extra,
        ]
      : o.only === 'sources' ? [['sources', () => refreshSources()]] : all;
  for (const [name, fn] of steps) {
    // 한 단계가 길면 1~2분 — 끝낼 시간이 100초 넘게 남았을 때만 시작 (못 한 건 다음 번에, 읽는 쪽은 그동안 이전 저장본)
    if (Date.now() > o.deadline - 100_000) {
      out.skipped.push(name);
      continue;
    }
    const s = Date.now();
    try {
      await fn();
      out.done.push({ name, ms: Date.now() - s });
    } catch (e) {
      out.errors.push(`${name}: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 160)}`);
    }
  }
  out.ms = Date.now() - t0;
  const lastKey = o.only ? `radar:last-precompute:${o.only}` : 'radar:last-precompute';
  await prisma.trendCache
    .upsert({ where: { key: lastKey }, create: { key: lastKey, payload: out as object }, update: { payload: out as object, fetchedAt: new Date() } })
    .catch(() => {});
  return out;
}
