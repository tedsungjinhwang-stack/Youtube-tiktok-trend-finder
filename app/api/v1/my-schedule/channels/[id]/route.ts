import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { syncMyChannel, unsyncMyChannel } from '@/lib/google/calendar';
import { isMonetizationStatus } from '@/lib/monetization';
import { defaultGroupForPlatform, normalizeGroupInput } from '@/lib/todoist-groups';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

const ALLOWED_PLATFORMS = new Set(['YOUTUBE', 'TIKTOK', 'INSTAGRAM', 'FACEBOOK', 'THREADS', 'NAVER_CLIP']);

export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = await req.json();
  const data: {
    name?: string;
    platform?: string;
    category?: string | null;
    todoistGroup?: string;
    url?: string | null;
    adsense?: string | null;
    email?: string | null;
    phone?: string | null;
    profile?: string | null;
    tiktokUrl?: string | null;
    monetizationStatus?: string;
    isActive?: boolean;
  } = {};
  if (typeof body.name === 'string') data.name = body.name.trim();
  if (typeof body.platform === 'string' && ALLOWED_PLATFORMS.has(body.platform)) {
    data.platform = body.platform;
  }
  if ('category' in body) data.category = body.category?.trim() || null;
  if ('url' in body) data.url = body.url?.trim() || null;
  if ('adsense' in body) data.adsense = body.adsense?.trim() || null;
  if ('email' in body) data.email = body.email?.trim() || null;
  if ('phone' in body) data.phone = body.phone?.trim() || null;
  if ('profile' in body) data.profile = body.profile?.trim() || null;
  if ('tiktokUrl' in body) data.tiktokUrl = body.tiktokUrl?.trim() || null;
  // 정해진 세 값만 받는다. 잘못된 값은 조용히 무시 (DB CHECK 제약에 걸려 500 이 나지 않게)
  if (isMonetizationStatus(body.monetizationStatus)) data.monetizationStatus = body.monetizationStatus;
  if (typeof body.isActive === 'boolean') data.isActive = body.isActive;
  const group = normalizeGroupInput(body.todoistGroup);
  if (group) data.todoistGroup = group;
  // 플랫폼을 바꾸면 그룹도 따라간다 — 안 그러면 탭은 옮겨졌는데 전체 현황은 옛 그룹에 남는다
  else if (data.platform) data.todoistGroup = defaultGroupForPlatform(data.platform);
  const updated = await prisma.myChannel.update({ where: { id }, data });
  // 채널명 변경 또는 활성 상태 변경 → 캘린더 동기화
  if (data.name !== undefined || data.isActive !== undefined || data.todoistGroup !== undefined) {
    if (data.isActive === false) {
      unsyncMyChannel(id).catch(() => {});
    } else if (data.todoistGroup !== undefined) {
      // 그룹 이동: 기존 이벤트 지우고 다시 생성 (제목에 분류가 들어가므로)
      unsyncMyChannel(id)
        .then(() => syncMyChannel(id))
        .catch(() => {});
    } else {
      syncMyChannel(id).catch(() => {});
    }
  }
  return NextResponse.json({ success: true, data: updated });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params;
  // 캘린더 이벤트는 best-effort 로 해제. 실패해도 DB 삭제는 진행.
  await unsyncMyChannel(id).catch((e) => {
    console.warn('[channel delete] calendar unsync failed', id, (e as Error).message);
  });
  try {
    await prisma.myChannel.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    // P2025 = record not found → 이미 삭제됨, 성공으로 간주
    if (err.code === 'P2025') {
      return NextResponse.json({ success: true, warning: 'already deleted' });
    }
    console.error('[channel delete] failed', id, err.code, err.message);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: err.code ?? 'DB_ERROR',
          message: err.message ?? 'unknown error',
        },
      },
      { status: 500 }
    );
  }
}
