import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { defaultGroupForPlatform } from '@/lib/todoist';
import { normalizeGroupInput } from '@/lib/todoist-groups';
import { isMonetizationStatus, monetizationRank } from '@/lib/monetization';

export const dynamic = 'force-dynamic';

// 플랫폼 표시 순서 (1차 정렬용)
const PLATFORM_ORDER: Record<string, number> = {
  YOUTUBE: 0,
  TIKTOK: 1,
  INSTAGRAM: 2,
  FACEBOOK: 3,
  THREADS: 4,
  NAVER_CLIP: 5,
};
const ALLOWED_PLATFORMS = new Set(Object.keys(PLATFORM_ORDER));

/**
 * 표시 순서. 수창 전 채널은 플랫폼보다 먼저 보는 기준으로 두고 무조건 목록 맨 아래로 내린다.
 * 그 안에서 플랫폼 순서 → DB 정렬(연락처/sortOrder) 유지.
 * 상태값이 문자열이라 DB orderBy 로는 못 한다 (알파벳순이면 PRE_… 가 UNKNOWN 앞에 온다).
 * (컬럼 마이그레이션 전이면 undefined → 미확인 취급이라 기존 순서 그대로 나온다)
 */
function sortChannels<T extends { platform?: string | null; monetizationStatus?: string | null }>(
  rows: T[]
): T[] {
  return [...rows].sort((a, b) => {
    const mr = monetizationRank(a) - monetizationRank(b);
    if (mr !== 0) return mr;
    const ai = PLATFORM_ORDER[a.platform ?? 'YOUTUBE'] ?? 99;
    const bi = PLATFORM_ORDER[b.platform ?? 'YOUTUBE'] ?? 99;
    return ai - bi;
  });
}

function isMissingTable(e: unknown): boolean {
  const msg = (e as Error)?.message ?? '';
  return /relation .* does not exist|P2021|table .* does not exist/i.test(msg);
}

/** 마이그레이션 전 신규 컬럼(publishedUrl/todoistGroup 등) 이 없을 때 */
function isMissingColumn(e: unknown): boolean {
  const msg = (e as Error)?.message ?? '';
  return /column .* does not exist|P2022|Unknown argument/i.test(msg);
}

/** publishedUrl 컬럼 없이도 동작하도록 명시 select (폴백용) */
const VIDEO_SELECT_LEGACY = {
  id: true,
  channelId: true,
  title: true,
  notes: true,
  scheduledAt: true,
  status: true,
  youtubeVideoId: true,
  gcalEventId: true,
  gcalSyncedAt: true,
  todoistTaskId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function GET() {
  try {
    const channels = await prisma.myChannel.findMany({
      orderBy: [
        { phone: { sort: 'asc', nulls: 'last' } },
        { adsense: { sort: 'asc', nulls: 'last' } },
        { email: { sort: 'asc', nulls: 'last' } },
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
      include: {
        videos: { orderBy: { scheduledAt: 'asc' } },
        youtubeOauth: {
          select: {
            id: true,
            youtubeChannelName: true,
            accountEmail: true,
            lastSyncedAt: true,
            lastSyncError: true,
          },
        },
        materials: { orderBy: { createdAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'asc' } },
      },
    });
    return NextResponse.json({ success: true, data: sortChannels(channels) }, { headers: NO_STORE });
  } catch (e) {
    // 신규 컬럼 마이그레이션 전 → 레거시 select 로 재시도
    if (isMissingColumn(e)) {
      try {
        const channels = await prisma.myChannel.findMany({
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          include: {
            videos: { orderBy: { scheduledAt: 'asc' }, select: VIDEO_SELECT_LEGACY },
            materials: { orderBy: { createdAt: 'asc' } },
            attachments: { orderBy: { createdAt: 'asc' } },
          },
        });
        return NextResponse.json(
          {
            success: true,
            data: sortChannels(channels),
            warning: 'DB 마이그레이션 미실행 (publishedUrl 등). 일부 기능이 비활성화됩니다.',
          },
          { headers: NO_STORE }
        );
      } catch {
        /* 아래 공통 에러 처리로 */
      }
    }
    if (isMissingTable(e)) {
      // ChannelYouTubeOAuth 만 없는 경우 → include 없이 재시도
      try {
        const channels = await prisma.myChannel.findMany({
          orderBy: [
        { phone: { sort: 'asc', nulls: 'last' } },
        { adsense: { sort: 'asc', nulls: 'last' } },
        { email: { sort: 'asc', nulls: 'last' } },
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
          include: {
            videos: { orderBy: { scheduledAt: 'asc' } },
            materials: { orderBy: { createdAt: 'asc' } },
        attachments: { orderBy: { createdAt: 'asc' } },
          },
        });
        return NextResponse.json({
          success: true,
          data: sortChannels(channels).map((c) => ({ ...c, youtubeOauth: null })),
          warning:
            'YouTube 동기화 테이블 (ChannelYouTubeOAuth) 미생성. 새 마이그레이션 SQL 을 실행해주세요.',
        }, { headers: NO_STORE });
      } catch {
        return NextResponse.json({
          success: true,
          data: [],
          warning:
            'DB 마이그레이션 미실행: MyChannel 테이블이 없습니다. Supabase SQL Editor 에서 마이그레이션 SQL 을 실행해주세요.',
        }, { headers: NO_STORE });
      }
    }
    return NextResponse.json(
      { success: false, error: { code: 'DB_ERROR', message: (e as Error).message } },
      { status: 500, headers: NO_STORE }
    );
  }
}

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' } as const;

export async function POST(req: Request) {
  const body = await req.json();
  const { name, category, url, platform, todoistGroup, email, profile, tiktokUrl, monetizationStatus } =
    body as {
    name?: string;
    category?: string;
    url?: string;
    platform?: string;
    todoistGroup?: string;
    /** 스레드 계정은 추가할 때부터 이메일·프로필을 같이 받는다 */
    email?: string;
    profile?: string;
    /** 같이 올리는 틱톡 계정 */
    tiktokUrl?: string;
    /** 수익창출 상태 — 안 주면 미확인(UNKNOWN) */
    monetizationStatus?: string;
  };
  const trimmedName = name?.trim() || '';
  const normalizedPlatform =
    platform && ALLOWED_PLATFORMS.has(platform) ? platform : 'YOUTUBE';
  // 'instagram' 같은 별칭도 받는다. 모르는 값이면 플랫폼으로 정한다
  const normalizedGroup = normalizeGroupInput(todoistGroup) ?? defaultGroupForPlatform(normalizedPlatform);
  try {
    // 이름 중복 체크 (대소문자 무시). 비어있으면 패스 (YouTube 가 자동 채움)
    // 같은 플랫폼 안에서만 본다 — 인스타와 틱톡은 같은 핸들을 쓰는 계정이 있다
    if (trimmedName) {
      const existing = await prisma.myChannel.findFirst({
        where: {
          name: { equals: trimmedName, mode: 'insensitive' },
          platform: normalizedPlatform,
        },
      });
      if (existing) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'DUPLICATE_NAME',
              message: `같은 이름의 채널이 이미 있습니다: "${existing.name}"`,
            },
          },
          { status: 409 }
        );
      }
    }
    const max = await prisma.myChannel.aggregate({ _max: { sortOrder: true } });
    const created = await prisma.myChannel.create({
      data: {
        name: trimmedName || '(미설정)',
        platform: normalizedPlatform,
        todoistGroup: normalizedGroup,
        category: category?.trim() || null,
        url: url?.trim() || null,
        email: email?.trim() || null,
        profile: profile?.trim() || null,
        tiktokUrl: tiktokUrl?.trim() || null,
        monetizationStatus: isMonetizationStatus(monetizationStatus) ? monetizationStatus : 'UNKNOWN',
        sortOrder: (max._max.sortOrder ?? 0) + 1,
      },
    });
    return NextResponse.json({ success: true, data: created });
  } catch (e) {
    if (isMissingTable(e)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'MIGRATION_NEEDED',
            message:
              'DB 마이그레이션 미실행. Supabase SQL Editor 에서 MyChannel/ScheduledVideo/GoogleOAuth 테이블을 만든 뒤 다시 시도하세요.',
          },
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { success: false, error: { code: 'DB_ERROR', message: (e as Error).message } },
      { status: 500 }
    );
  }
}
