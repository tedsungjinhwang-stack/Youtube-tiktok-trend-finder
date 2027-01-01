/**
 * 롱폼 대시보드·꿀통레이더 글자판 자료 읽기.
 * PC 판은 수집기가 만든 파일(D:\radar-local\longform\out)을 그대로 읽고,
 * 웹은 PC 가 보내 둔 결과(TrendCache)만 읽는다 — 웹에서는 아무것도 수집·계산하지 않는다(2027-01-02).
 */
import { promises as fs } from 'fs';
import path from 'path';
import { prisma } from '@/lib/db';
import type { LfDay, LfDetail, LfIndex } from './types';

export const ON_PC = process.env.NEXT_PUBLIC_RADAR_LOCAL === '1';
export const LF_HOME = process.env.LONGFORM_HOME || 'D:\\radar-local\\longform';

async function file<T>(name: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(LF_HOME, 'out', ...name.split('/')) + '.json', 'utf8')) as T;
  } catch {
    return null;
  }
}

async function row<T>(key: string): Promise<T | null> {
  const r = await prisma.trendCache.findUnique({ where: { key }, select: { payload: true } }).catch(() => null);
  return (r?.payload as T | undefined) ?? null;
}

export const readIndex = () => (ON_PC ? file<LfIndex>('longform-index') : row<LfIndex>('longform-index'));
export const readDay = (day: string) => (ON_PC ? file<LfDay>(`longform-${day}`) : row<LfDay>(`longform-${day}`));

/** lf.py 의 shard() 와 같은 계산 */
const shard = (id: string) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 64;

export async function readDetail(id: string): Promise<LfDetail | null> {
  if (!ON_PC) return row<LfDetail>(`lfd:${id}`);
  const box = await file<Record<string, LfDetail>>(`detail/${shard(id)}`);
  return box?.[id] ?? null;
}

export const readRadarText = <T>() => row<T>('radar:web-text');
