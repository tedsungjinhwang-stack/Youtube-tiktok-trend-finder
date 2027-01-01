/**
 * 새로이 쿠팡 수집 — 이 PC 에서 쿠팡 공식 Open API 를 불러 대시보드의 쿠팡 탭으로 올린다.
 *
 *   node collect.mjs setup     처음 설정 (쿠팡 키 입력)
 *   node collect.mjs run       지금 한 번 수집 (--quiet: 창 없이 돌 때)
 *   node collect.mjs auto-on   1시간마다 자동 수집 켜기
 *   node collect.mjs auto-off  자동 수집 끄기
 *
 * 쿠팡 키는 이 폴더의 config.json 에만 저장되고 어디로도 보내지 않는다.
 * 주문 응답에 들어 있는 구매자 이름·전화·주소도 보내지 않는다 — 상품별 하루 합계만 만들어 올린다.
 */
import { createHmac } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG = join(HERE, 'config.json');
const LOG = join(HERE, 'log.txt');
const TASK = 'SaeroiCoupang';
const quiet = process.argv.includes('--quiet');

/** 처음에는 90일, 그 뒤로는 하루 한 번 30일을 다시 읽어 늦게 취소·반품된 주문을 반영한다 */
const FIRST_DAYS = 90;
const FULL_DAYS = 30;
const QUICK_DAYS = 3;
/** 쿠팡 로켓그로스 API 는 1분에 50번까지 */
const GAP_MS = Number(process.env.COUPANG_GAP_MS ?? 1300);
const HOST = process.env.COUPANG_HOST ?? 'https://api-gateway.coupang.com';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const load = () => JSON.parse(readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, ''));
const save = (c) => writeFileSync(CONFIG, JSON.stringify(c, null, 2));

function say(text) {
  if (!quiet) console.log(text);
  try {
    if (existsSync(LOG) && statSync(LOG).size > 500_000) writeFileSync(LOG, '');
    appendFileSync(LOG, `${new Date().toISOString()} ${text}\n`);
  } catch {
    /* 기록을 못 남겨도 수집은 한다 */
  }
}

/* ─────────────── 날짜 (한국시간) ─────────────── */

const kst = (d) => new Date(d.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
const addDays = (date, n) => kst(new Date(Date.parse(`${date}T00:00:00+09:00`) + n * 86_400_000));
/** [from, to] 를 n 일 이하 토막으로 */
function chunks(from, to, n) {
  const out = [];
  for (let a = from; a <= to; a = addDays(a, n)) {
    const b = addDays(a, n - 1);
    out.push([a, b < to ? b : to]);
  }
  return out;
}

/* ─────────────── 쿠팡 호출 ─────────────── */

class CoupangError extends Error {
  constructor(status, body) {
    super(explain(status, body));
    this.status = status;
  }
}

/** 쿠팡이 준 오류를 무엇을 하면 되는지로 바꾼다 */
function explain(status, body) {
  let text = String(body);
  try {
    text = JSON.parse(text).message ?? text;
  } catch {
    /* JSON 이 아니면 받은 글 그대로 */
  }
  text = String(text).replace(/\s+/g, ' ').slice(0, 160);
  const ip = text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/)?.[0];
  if (/ip/i.test(text) && ip) return `쿠팡에 등록되지 않은 IP 예요. WING 에서 ${ip} 를 추가해 주세요`;
  if (/expired/i.test(text)) return '쿠팡 키 기간이 끝났거나 PC 시계가 틀려요. WING 에서 키를 다시 발급하거나 시계를 맞춰 주세요';
  if (status === 401) return `쿠팡 키가 맞지 않아요 (${text})`;
  if (status === 403) return `쿠팡이 이 키를 막았어요. 새로 발급했다면 하루쯤 걸릴 수 있어요 (${text})`;
  if (status === 429) return '쿠팡이 잠시 쉬라고 했어요. 다음 수집 때 이어서 해요';
  return `쿠팡이 오류를 돌려줬어요: ${status} ${text}`;
}

let lastCall = 0;
async function coupang(cfg, path, query) {
  for (let attempt = 1; ; attempt++) {
    await sleep(Math.max(0, lastCall + GAP_MS - Date.now()));
    lastCall = Date.now();
    // 서명은 "yyMMddTHHmmssZ + GET + 경로 + 쿼리" 를 HmacSHA256 으로 (쿠팡 개발자센터)
    const at = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').slice(2);
    const signature = createHmac('sha256', cfg.secretKey).update(at + 'GET' + path + query).digest('hex');
    let status = 0;
    let body = '';
    try {
      const res = await fetch(`${HOST}${path}${query ? `?${query}` : ''}`, {
        headers: {
          'Content-Type': 'application/json;charset=UTF-8',
          Authorization: `CEA algorithm=HmacSHA256, access-key=${cfg.accessKey}, signed-date=${at}, signature=${signature}`,
          'X-Requested-By': cfg.vendorId,
        },
        signal: AbortSignal.timeout(60_000),
      });
      status = res.status;
      body = await res.text();
    } catch (e) {
      if (attempt >= 3) throw new Error(`쿠팡에 연결하지 못했어요 (${e.message})`);
      await sleep(3000 * attempt);
      continue;
    }
    if (status === 200) {
      const json = JSON.parse(body);
      // 본문 안에 오류 코드를 넣어 주는 경우가 있다
      if (json.code !== undefined && !['200', 'SUCCESS'].includes(String(json.code))) throw new CoupangError(Number(json.code) || 200, json.message ?? body);
      return json;
    }
    if ((status === 429 || status >= 500) && attempt < 4) {
      await sleep((status === 429 ? 20_000 : 3000) * attempt * (GAP_MS ? 1 : 0));
      continue;
    }
    throw new CoupangError(status, body);
  }
}

/** nextToken 이 없어질 때까지 이어 읽는다 */
async function pages(cfg, path, params, onRow) {
  let token = '';
  for (let n = 0; n < 2000; n++) {
    const query = [...params, ...(token ? [['nextToken', token]] : [])].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const json = await coupang(cfg, path, query);
    for (const row of json.data ?? []) onRow(row);
    const next = json.nextToken ? String(json.nextToken) : '';
    if (!next || next === token) return;
    token = next;
  }
  throw new Error('쿠팡 응답이 끝나지 않아요');
}

const MP = (cfg) => `/v2/providers/openapi/apis/api/v5/vendors/${cfg.vendorId}/ordersheets`;
const RG = (cfg) => `/v2/providers/rg_open_api/apis/api/v1/vendors/${cfg.vendorId}/rg/orders`;
const RG_STOCK = (cfg) => `/v2/providers/rg_open_api/apis/api/v1/vendors/${cfg.vendorId}/rg/inventory/summaries`;
const REVENUE = '/v2/providers/openapi/apis/api/v1/revenue-history';
const MP_STATUS = ['ACCEPT', 'INSTRUCT', 'DEPARTURE', 'DELIVERING', 'FINAL_DELIVERY', 'NONE_TRACKING'];

/** 금액은 {units, nanos} 로도, 숫자·문자열로도 온다 */
const won = (v) => Math.round(Number(typeof v === 'object' && v ? v.units : v) || 0);

/** 판매자배송 주문. 반품 완료된 주문은 쿠팡이 목록에서 빼 주므로 다시 읽으면 저절로 빠진다 */
async function marketplace(cfg, from, to, add) {
  const seen = new Set();
  // 입금이 며칠 늦은 주문도 잡히게, 주문일은 조금 앞에서부터 읽고 결제일로 센다
  for (const [a, b] of chunks(addDays(from, -4), to, 7)) {
    for (const status of MP_STATUS) {
      await pages(cfg, MP(cfg), [['createdAtFrom', `${a}+09:00`], ['createdAtTo', `${b}+09:00`], ['status', status], ['maxPerPage', '50']], (sheet) => {
        if (seen.has(sheet.shipmentBoxId) || !sheet.paidAt) return;
        seen.add(sheet.shipmentBoxId);
        const date = kst(new Date(/Z|[+-]\d\d:?\d\d$/.test(sheet.paidAt) ? sheet.paidAt : `${sheet.paidAt}+09:00`));
        for (const it of sheet.orderItems ?? []) {
          const qty = Number(it.shippingCount) || 0;
          const cancelQty = it.canceled ? qty : Math.min(qty, (Number(it.cancelCount) || 0) + (Number(it.holdCountForCancel) || 0));
          const gross = won(it.orderPrice) || won(it.salesPrice) * qty;
          const left = qty ? (qty - cancelQty) / qty : 0;
          add(date, {
            optionId: String(it.vendorItemId),
            productName: it.sellerProductName || it.vendorItemName || '',
            optionName: it.sellerProductItemName || '',
            qty,
            cancelQty,
            gross,
            cancel: qty ? Math.round((gross * cancelQty) / qty) : 0,
            // 쿠팡이 부담하는 할인(coupangDiscount)은 내 비용이 아니다
            coupon: Math.round((won(it.instantCouponDiscount) + won(it.downloadableCouponDiscount)) * left),
          });
        }
      });
    }
  }
}

/** 로켓그로스 주문. 취소·쿠폰은 쿠팡이 이 API 로 알려 주지 않는다 */
async function rocketGrowth(cfg, from, to, add) {
  const seen = new Set();
  for (const [a, b] of chunks(from, to, 15)) {
    await pages(cfg, RG(cfg), [['paidDateFrom', a.replaceAll('-', '')], ['paidDateTo', b.replaceAll('-', '')]], (order) => {
      if (seen.has(order.orderId)) return;
      seen.add(order.orderId);
      for (const it of order.orderItems ?? []) {
        const qty = Number(it.salesQuantity) || 0;
        add(kst(new Date(Number(order.paidAt))), {
          optionId: String(it.vendorItemId), productName: it.productName ?? '', optionName: '',
          qty, cancelQty: 0, gross: Math.round((Number(it.unitSalesPrice) || 0) * qty), cancel: 0, coupon: 0,
        });
      }
    });
  }
}

/** 정산 내역에서 상품별 실제 수수료율을 읽는다 */
async function feeRates(cfg, to) {
  const out = new Map();
  let token = '';
  for (let n = 0; n < 200; n++) {
    const q = `vendorId=${cfg.vendorId}&recognitionDateFrom=${addDays(to, -29)}&recognitionDateTo=${addDays(to, -1)}&token=${encodeURIComponent(token)}&maxPerPage=50`;
    const json = await coupang(cfg, REVENUE, q);
    for (const row of json.data ?? []) {
      for (const it of row.items ?? []) if (Number(it.serviceFeeRatio) > 0) out.set(String(it.vendorItemId), Number(it.serviceFeeRatio));
    }
    if (!json.hasNext || !json.nextToken) break;
    token = String(json.nextToken);
  }
  return out;
}

/* ─────────────── 대시보드로 올리기 ─────────────── */

async function push(cfg, body) {
  let res;
  try {
    res = await fetch(`${cfg.dashboard}/api/v1/coupang/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.pushKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e) {
    throw new Error(`대시보드에 연결하지 못했어요 (${e.message})`);
  }
  if (res.status === 401) throw new Error('대시보드 열쇠가 바뀌었어요. 쿠팡 탭에서 수집 프로그램을 다시 받아 주세요');
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) throw new Error(`대시보드가 저장하지 못했어요 (${res.status} ${json.error ?? ''})`);
  return json;
}

/* ─────────────── 수집 ─────────────── */

async function collect(cfg) {
  const today = kst(new Date());
  const full = cfg.lastFull !== today;
  const from = addDays(today, -((cfg.lastFull ? (full ? FULL_DAYS : QUICK_DAYS) : FIRST_DAYS) - 1));
  say(`수집 시작: ${from} ~ ${today}`);

  const days = new Map();
  for (let d = from; d <= today; d = addDays(d, 1)) days.set(d, new Map());
  const items = new Map();
  let orders = 0;
  const add = (date, row) => {
    const day = days.get(date);
    if (!day || !/^\d{5,20}$/.test(row.optionId)) return;
    orders += 1;
    const cur = day.get(row.optionId);
    if (!cur) day.set(row.optionId, { ...row });
    else for (const k of ['qty', 'cancelQty', 'gross', 'cancel', 'coupon']) cur[k] += row[k];
    items.set(row.optionId, { optionId: row.optionId, productName: row.productName.slice(0, 500), optionName: row.optionName.slice(0, 500) });
  };

  // 한쪽이라도 실패하면 아무것도 올리지 않는다 — 반쪽 매출로 맞는 숫자를 덮으면 안 된다
  if (cfg.channels.marketplace) await marketplace(cfg, from, today, add);
  if (cfg.channels.rocketGrowth) {
    await rocketGrowth(cfg, from, today, add);
    await pages(cfg, RG_STOCK(cfg), [], (r) => {
      const optionId = String(r.vendorItemId);
      const stock = Number(r.inventoryDetails?.totalOrderableQuantity);
      if (/^\d{5,20}$/.test(optionId) && Number.isFinite(stock)) {
        items.set(optionId, { ...(items.get(optionId) ?? { optionId }), stock: Math.max(0, stock) });
      }
    });
  }
  if (full && cfg.channels.marketplace) {
    try {
      for (const [optionId, feeRate] of await feeRates(cfg, today)) items.set(optionId, { ...(items.get(optionId) ?? { optionId }), feeRate });
    } catch (e) {
      say(`수수료율은 이번에 못 읽었어요: ${e.message}`);
    }
  }

  const list = [...days].map(([date, rows]) => ({ date, rows: [...rows.values()].map((r) => ({ ...r, productName: r.productName.slice(0, 500), optionName: r.optionName.slice(0, 500) })) }));
  let kept = 0;
  for (let i = 0; i < list.length; i += 10) {
    const last = i + 10 >= list.length;
    const r = await push(cfg, { type: 'data', sales: list.slice(i, i + 10), items: last ? [...items.values()] : [], note: last ? `최근 ${list.length}일 · 주문 상품 ${orders}건` : '' });
    kept += r.skipped?.length ?? 0;
  }
  if (full) save({ ...load(), lastFull: today });
  say(`완료: ${list.length}일, 주문 상품 ${orders}건${kept ? ` (파일로 확정된 ${kept}일은 그대로 둠)` : ''}`);
}

async function run() {
  if (!existsSync(CONFIG) || !load().accessKey) {
    say('먼저 「1_처음설정」을 실행해 주세요');
    process.exitCode = 1;
    return;
  }
  const cfg = load();
  try {
    await collect(cfg);
  } catch (e) {
    say(`실패: ${e.message}`);
    process.exitCode = 1;
    await push(cfg, { type: 'error', note: e.message.slice(0, 300) }).catch((x) => say(x.message));
  }
}

/* ─────────────── 처음 설정 ─────────────── */

async function setup() {
  const old = existsSync(CONFIG) ? load() : {};
  if (!old.dashboard || !old.pushKey) throw new Error('config.json 이 없어요. 대시보드에서 프로그램을 다시 받아 주세요');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (label, prev, secret) => {
    const hint = prev ? ` [그대로 두려면 엔터${secret ? '' : `: ${prev}`}]` : '';
    return (await rl.question(`${label}${hint}: `)).trim() || prev || '';
  };
  console.log('\nWING > 판매자정보 > 추가판매정보 > OPEN API 키 발급에서 받은 값을 붙여 넣어 주세요.');
  try {
    const me = await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(5000) });
    if (me.ok) console.log(`(키를 발급할 때 적을 이 PC 의 IP: ${await me.text()})`);
  } catch {
    /* IP 안내는 있으면 좋은 정도 */
  }
  const cfg = {
    ...old,
    vendorId: (await ask('\n업체코드 (A로 시작)', old.vendorId)).toUpperCase(),
    accessKey: await ask('Access Key', old.accessKey, true),
    secretKey: await ask('Secret Key', old.secretKey, true),
  };
  rl.close();
  if (!/^A\d{6,}$/.test(cfg.vendorId) || !cfg.accessKey || !cfg.secretKey) throw new Error('업체코드나 키가 비어 있어요. 다시 실행해 주세요');

  console.log('\n쿠팡에 연결해 보는 중...');
  const today = kst(new Date());
  const test = async (name, path, query) => {
    try {
      await coupang(cfg, path, query);
      console.log(`  ${name}: 연결됨`);
      return true;
    } catch (e) {
      console.log(`  ${name}: 안 됨 - ${e.message}`);
      return false;
    }
  };
  const e = encodeURIComponent;
  cfg.channels = {
    marketplace: await test('판매자배송 주문', MP(cfg), `createdAtFrom=${e(`${today}+09:00`)}&createdAtTo=${e(`${today}+09:00`)}&status=ACCEPT&maxPerPage=1`),
    rocketGrowth: await test('로켓그로스 주문', RG(cfg), `paidDateFrom=${today.replaceAll('-', '')}&paidDateTo=${today.replaceAll('-', '')}`),
  };
  delete cfg.lastFull;
  save(cfg);
  if (!cfg.channels.marketplace && !cfg.channels.rocketGrowth) {
    throw new Error('둘 다 연결되지 않았어요. 위 안내를 확인하고 다시 실행해 주세요 (적은 키는 저장해 뒀어요)');
  }
  await push(cfg, { type: 'hello' });
  console.log('  대시보드: 연결됨\n\n설정이 끝났어요. 이제 「2_지금수집」을 실행해 주세요.');
}

/* ─────────────── 자동 실행 (윈도우 작업 스케줄러) ─────────────── */

function auto(on) {
  if (process.platform !== 'win32') throw new Error('자동 수집은 윈도우에서만 켤 수 있어요');
  const vbs = join(HERE, 'hidden.vbs');
  if (on) {
    // 1시간마다 검은 창이 번쩍이지 않게 숨겨서 실행한다. 한글 경로 때문에 UTF-16 으로 저장
    const q = (s) => `""${s}""`;
    const line = `CreateObject("WScript.Shell").Run "${q(process.execPath)} ${q(join(HERE, 'collect.mjs'))} run --quiet", 0, False\r\n`;
    writeFileSync(vbs, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(line, 'utf16le')]));
  }
  const args = on ? ['/create', '/f', '/tn', TASK, '/sc', 'hourly', '/mo', '1', '/tr', `wscript.exe "${vbs}"`] : ['/delete', '/f', '/tn', TASK];
  const r = spawnSync('schtasks', args, { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('작업 스케줄러가 거절했어요');
  console.log(on ? '\nPC 가 켜져 있는 동안 1시간마다 자동으로 수집해요.' : '\n자동 수집을 껐어요.');
}

const command = process.argv[2] ?? 'run';
try {
  if (command === 'setup') await setup();
  else if (command === 'auto-on' || command === 'auto-off') auto(command === 'auto-on');
  else await run();
} catch (e) {
  say(`\n${e.message}`);
  process.exitCode = 1;
}
