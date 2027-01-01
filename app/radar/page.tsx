import { pageData, type PageData } from '@/lib/radar/page';
import { pcOffSince, viaPc } from '@/lib/radar/viaPc';
import { ON_WEB } from '@/lib/radar/webKey';
import { RadarClient } from './radar-client';

export const dynamic = 'force-dynamic';
// 화면의 서버 액션(편성표·황금키워드 등 외부 조회)도 이 시간 안에서 돈다
export const maxDuration = 60;

/** 꿀통레이더 — PC 에서는 수집기가 모은 것으로 바로 계산하고, 웹에서는 PC 가 보내 둔 같은 결과를 읽는다 */
export default async function Page() {
  if (!ON_WEB) return <RadarClient {...await pageData()} />;
  const [d, off] = await Promise.all([viaPc<PageData>('page', [], true).catch(() => null), pcOffSince()]);
  if (!d) {
    return (
      <p className="mx-auto max-w-lg px-4 py-16 text-center text-sm font-semibold text-muted-foreground">
        레이더 PC가 보낸 결과가 아직 없습니다. PC를 켜고 1분쯤 뒤에 새로고침해 주세요.
      </p>
    );
  }
  return <RadarClient {...d} pcOffSince={off} />;
}
