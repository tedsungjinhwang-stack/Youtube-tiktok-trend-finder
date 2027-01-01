import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { channelHref } from '@/lib/channel-url';
import { isPreMonetization } from '@/lib/monetization';
import { resolveGroup } from '@/lib/todoist-groups';

export const dynamic = 'force-dynamic';

/**
 * 폰 홈 화면 위젯 전용 읽기 주소 — GET /api/v1/widget/<비밀 주소>
 *
 * 위젯에는 로그인 쿠키가 없어서, 추측할 수 없는 주소 자체가 열쇠다.
 * DB 에는 해시만 둔다 (Credential.service = 'WIDGET_KEY_HASH'). 주소를 바꾸려면 이 행만 바꾸면 된다.
 * 주소가 새더라도 큰일이 없도록 위젯에 그리는 것만 내보낸다 — 이메일·애드센스·폰·메모는 넣지 않는다.
 */
const KEY_SERVICE = 'WIDGET_KEY_HASH';
const RECENT_POSTS = 30;
const HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex',
} as const;

async function isWidgetKey(key: string): Promise<boolean> {
  if (!/^[a-f0-9]{48}$/.test(key)) return false;
  const row = await prisma.credential.findUnique({ where: { service: KEY_SERVICE } });
  if (!row) return false;
  const given = createHash('sha256').update(key).digest();
  const expected = Buffer.from(row.value, 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function GET(_req: Request, { params }: { params: { key: string } }) {
  try {
    if (!(await isWidgetKey(params.key))) {
      return NextResponse.json({ success: false }, { status: 404, headers: HEADERS });
    }
    const now = new Date();
    const [channels, last, ahead, posts] = await Promise.all([
      prisma.myChannel.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          platform: true,
          todoistGroup: true,
          url: true,
          monetizationStatus: true,
        },
      }),
      prisma.scheduledVideo.groupBy({ by: ['channelId'], _max: { scheduledAt: true } }),
      prisma.scheduledVideo.groupBy({
        by: ['channelId'],
        where: { scheduledAt: { gt: now } },
        _count: { _all: true },
      }),
      prisma.scheduledVideo.findMany({
        // 유튜브는 예약 단계에서 이미 링크가 붙는다 → 시각이 지난 것만 '발행'으로 본다
        where: {
          scheduledAt: { lte: now },
          publishedUrl: { startsWith: 'https://' },
          channel: { isActive: true },
        },
        orderBy: { scheduledAt: 'desc' },
        take: RECENT_POSTS,
        select: {
          id: true,
          title: true,
          scheduledAt: true,
          publishedUrl: true,
          channel: { select: { name: true } },
        },
      }),
    ]);
    const lastAt = new Map(last.map((r) => [r.channelId, r._max.scheduledAt]));
    const left = new Map(ahead.map((r) => [r.channelId, r._count._all]));

    // 예약을 안 쓰는 그룹(스레드, 바로 올리는 인스타)은 전부 '예약 없음'이라 숫자를 못 믿게 만든다.
    // 유튜브는 늘 넣고(다 떨어졌을 때가 제일 급하다), 나머지는 잡힌 예약이 하나라도 있는 그룹만 넣는다.
    const groupOf = (c: (typeof channels)[number]) => resolveGroup(c.todoistGroup, c.platform);
    const scheduling = new Set<string>(['youtube']);
    for (const c of channels) if (left.get(c.id)) scheduling.add(groupOf(c));

    return NextResponse.json(
      {
        success: true,
        channels: channels
          .filter((c) => scheduling.has(groupOf(c)))
          .map((c) => ({
            id: c.id,
            name: c.name,
            pre: isPreMonetization(c),
            last: lastAt.get(c.id)?.getTime() ?? null,
            left: left.get(c.id) ?? 0,
            url: channelHref(c.platform, c.url),
          })),
        posts: posts.map((p) => ({
          id: p.id,
          title: p.title.slice(0, 90),
          channel: p.channel.name,
          at: p.scheduledAt.getTime(),
          url: p.publishedUrl,
        })),
      },
      { headers: HEADERS }
    );
  } catch {
    return NextResponse.json({ success: false }, { status: 500, headers: HEADERS });
  }
}
