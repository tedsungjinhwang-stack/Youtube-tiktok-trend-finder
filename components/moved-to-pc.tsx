/** 꿀통레이더·에셋 채널을 PC 로 옮긴 뒤(2026-12-24) 웹에서 옛 주소로 들어온 사람에게 보여 주는 안내 */
export const RADAR_ON_PC = process.env.NEXT_PUBLIC_RADAR_LOCAL !== '1';

export function MovedToPc({ path }: { path: string }) {
  const url = `http://127.0.0.1:3100${path}`;
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-lg font-bold tracking-tight">이 화면은 PC로 옮겼습니다</h1>
      <p className="mt-2 text-sm text-muted-foreground">레이더가 도는 PC에서 아래 주소로 여세요. 휴대폰에서는 열리지 않습니다.</p>
      <a href={url} className="mt-4 inline-block font-bold text-brand underline">
        {url}
      </a>
    </div>
  );
}
