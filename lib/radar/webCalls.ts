/**
 * PC 쪽 — 웹이 부탁할 수 있는 요청 목록과, 매시간 미리 보내 둘 화면들.
 * 여기 없는 이름은 웹에서 부탁해도 PC 가 하지 않는다.
 */
import * as A from '@/app/radar/actions';
import { HOT_PRESETS, NAV_ITEMS, type HotPreset } from '@/app/radar/menu';
import * as brief from '@/app/api/radar/brief/route';
import * as insight from '@/app/api/radar/insight/route';
import * as outlook from '@/app/api/radar/outlook/route';
import * as packPlan from '@/app/api/radar/pack-plan/route';
import * as playbook from '@/app/api/radar/playbook/route';
import * as remix from '@/app/api/radar/remix/route';
import { pageData } from './page';

/** 요청마다 조건 모양이 다르다 */
type Call = (...args: any[]) => Promise<unknown>;

/** 주소로 부르는 것(AI 분석 등)을 같은 조건으로 부른다 */
const http =
  (fn: (req: Request) => Promise<Response>, method: 'GET' | 'POST'): Call =>
  async (q: Record<string, string> = {}) =>
    (await fn(new Request(`http://pc/?${new URLSearchParams(q)}`, { method }))).json();

const ACTIONS: Record<string, Call> = { ...A };
const CALLS: Record<string, Call> = {
  ...ACTIONS,
  page: pageData,
  'get.brief': http(brief.GET, 'GET'),
  'post.brief': http(brief.POST, 'POST'),
  'get.insight': http(insight.GET, 'GET'),
  'post.insight': http(insight.POST, 'POST'),
  'get.outlook': http(outlook.GET, 'GET'),
  'get.pack-plan': http(packPlan.GET, 'GET'),
  'post.pack-plan': http(packPlan.POST, 'POST'),
  'get.playbook': http(playbook.GET, 'GET'),
  'get.remix': http(remix.GET, 'GET'),
  'post.remix': http(remix.POST, 'POST'),
};

export const webCall = (name: string): Call | null => (Object.hasOwn(CALLS, name) ? CALLS[name] : null);

/** HotView 가 처음 열릴 때 묻는 조건과 같게 */
const hotArgs = (p: HotPreset, window = p.window ?? 6) => ({
  format: p.format ?? 'shorts',
  window,
  sort: p.sort ?? 'rising',
  excludeWhale: false,
  folders: p.folders,
  multiple: 0,
  calmSurge: false,
  revival: false,
  foreign: !!p.folders?.length,
});

const hotInsight = (key: string, p: HotPreset, window = p.window ?? 6) => ({
  kind: 'hot',
  preset: key,
  title: p.title,
  format: p.format ?? 'shorts',
  window: String(window),
  ...(p.folders?.length ? { folders: p.folders.join(',') } : {}),
});

/** 웹에 미리 보내 둘 것 — 메뉴를 처음 눌렀을 때 나오는 화면 전부 + 자주 바꾸는 기간 */
export function snapshotCalls(): { name: string; args: unknown[] }[] {
  const out: { name: string; args: unknown[] }[] = [];
  const add = (name: string, ...args: unknown[]) => out.push({ name, args });
  add('page');
  for (const n of ['homeAction', 'watchlistAction', 'matchAdminAction', 'personsAction', 'scheduleAction', 'seasonAction', 'goldenAction', 'speedAction', 'awardsAction', 'rookiesInPacksAction']) add(n);
  add('candidatesAction', 'new');
  for (const kind of ['sketch', 'yt_variety']) add('sourcesAction', kind);
  for (const period of ['24h', '7d']) add('radarDataAction', period);
  for (const period of ['24h', '7d', '30d']) add('rankingAction', { format: 'all', period, excludeWhale: true, folderId: null, watchedOnly: false, q: '', offset: 0 });
  add('pastHitsAction', { format: 'shorts', sort: 'views', folder: null, q: '', offset: 0 });

  for (const [key, p] of Object.entries(HOT_PRESETS)) {
    for (const w of [6, 24, 48] as const) {
      add('hotVideosAction', hotArgs(p, w));
      add('get.insight', hotInsight(key, p, w));
    }
  }
  for (const it of NAV_ITEMS) {
    if (it.packs) {
      const p: HotPreset = { title: `${it.label} 채널팩에서 터진 쇼츠`, subtitle: '', folders: it.packs.folders, window: 24 };
      add('hotVideosAction', hotArgs(p));
      add('get.insight', hotInsight(`pack-${it.key}`, p));
    }
    if (it.category) add('get.insight', { kind: 'rising', period: '3d', cats: it.category.join(',') });
  }
  for (const period of ['24h', '3d', '7d']) add('get.insight', { kind: 'rising', period });
  for (const kind of ['person', 'golden']) add('get.insight', { kind });
  for (const r of ['brief', 'pack-plan', 'playbook', 'outlook']) add(`get.${r}`, {});
  add('get.outlook', { foreign: '1' });
  return out;
}
