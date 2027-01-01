import type { Metadata } from 'next';
import { CoupangClient } from './coupang-client';

export const metadata: Metadata = { title: '쿠팡' };

/** 쿠팡 판매 현황 — 매출·순익·광고·재고 */
export default function CoupangPage() {
  return <CoupangClient />;
}
