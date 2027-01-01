import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { channelHref } from '@/lib/channel-url';
import { isPreMonetization } from '@/lib/monetization';
import { resolveGroup, type DashboardGroup } from '@/lib/todoist-groups';

export const dynamic = 'force-dynamic';

/**
 * 폰 홈 화면 위젯 전용 읽기 주소 — GET /api/v1/widget/<비밀 주소>
 *
 * 위젯에는 로그인 쿠키가 없어서, 추측할 수 없는 주소 자체가 열쇠다.
 * DB 에는 해시만 둔다 (Credential.service = 'WIDGET_KEY_HASH'). 주소를 바꾸려면 이 행만 바꾸면 된다.
 * 주소가 새더라도 큰일이 없도록 위젯에 그리는 것만 내보낸다 — 이메일·애드센스·폰·메모는 넣지 않는다.
 */
const KEY_SERVICE = 'WIDGET_KEY_HASH';
/** 위젯 탭. 스레드는 예약을 안 써서 뺀다 */
const GROUPS: DashboardGroup[] = ['youtube', 'shopping', 'tiktok', 'naverclip'];
/** 그룹마다 따로 센다 — 한 번에 뽑으면 하루 수십 개씩 나가는 유튜브가 인스타 글을 밀어낸다 */
const POSTS_PER_GROUP = 12;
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
    const [all, last, ahead] = await Promise.all([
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
    ]);
    const lastAt = new Map(last.map((r) => [r.channelId, r._max.scheduledAt]));
    const left = new Map(ahead.map((r) => [r.channelId, r._count._all]));
    const channels = all
      .map((c) => ({ ...c, group: resolveGroup(c.todoistGroup, c.platform) }))
      .filter((c) => GROUPS.includes(c.group));

    const posts = await Promise.all(
      GROUPS.map(async (group) => {
        const ids = channels.filter((c) => c.group === group).map((c) => c.id);
        if (ids.length === 0) return [];
        const rows = await prisma.scheduledVideo.findMany({
          // 유튜브는 예약 단계에서 이미 링크가 붙는다 → 시각이 지난 것만 '발행'으로 본다
          where: {
            channelId: { in: ids },
            scheduledAt: { lte: now },
            publishedUrl: { startsWith: 'https://' },
          },
          orderBy: { scheduledAt: 'desc' },
          take: POSTS_PER_GROUP,
          select: {
            id: true,
            title: true,
            scheduledAt: true,
            publishedUrl: true,
            channel: { select: { name: true } },
          },
        });
        return rows.map((p) => ({
          id: p.id,
          group,
          title: p.title.slice(0, 90),
          channel: p.channel.name,
          at: p.scheduledAt.getTime(),
          url: p.publishedUrl,
        }));
      })
    );

    return NextResponse.json(
      {
        success: true,
        channels: channels.map((c) => ({
          id: c.id,
          group: c.group,
          name: c.name,
          pre: isPreMonetization(c),
          last: lastAt.get(c.id)?.getTime() ?? null,
          left: left.get(c.id) ?? 0,
          url: channelHref(c.platform, c.url),
        })),
        posts: posts.flat().sort((a, b) => b.at - a.at),
      },
      { headers: HEADERS }
    );
  } catch {
    return NextResponse.json({ success: false }, { status: 500, headers: HEADERS });
  }
}
