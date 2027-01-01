import { LongformClient } from './longform-client';
import { ON_PC } from '@/lib/longform/store';

export const dynamic = 'force-dynamic';

/** 롱폼 대시보드 — 계산은 PC 수집기(D:\radar-local\longform\lf.py)가 하고, 여기서는 그 결과만 보여 준다 */
export default function Page() {
  return <LongformClient onPc={ON_PC} />;
}
