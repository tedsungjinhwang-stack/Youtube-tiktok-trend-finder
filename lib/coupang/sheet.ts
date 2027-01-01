/**
 * 엑셀(.xlsx)·CSV 읽기 — 브라우저에서 돈다. 파일 자체는 서버로 보내지 않는다.
 * 쿠팡 보고서는 첫 시트의 값만 필요해서, 서식·수식은 읽지 않는다.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export type Cell = string | number;
export type Sheet = Cell[][];

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescapeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return ENTITY[e.toLowerCase()] ?? all;
  });
}

/** <t> 조각들을 이어 붙인다. 발음 표기(rPh)는 뺀다 */
function textOf(xml: string): string {
  let out = '';
  const body = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  for (let m = re.exec(body); m; m = re.exec(body)) out += unescapeXml(m[1]);
  return out;
}

/** "AB12" → 27 */
function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

function readXlsx(bytes: Uint8Array): Sheet {
  const files = unzipSync(bytes, {
    filter: (f) => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(f.name),
  });
  const get = (name: string) => {
    const key = Object.keys(files).find((k) => k.toLowerCase() === name.toLowerCase());
    return key ? strFromU8(files[key]) : null;
  };

  // 첫 시트 찾기: workbook 의 첫 <sheet r:id> → rels 의 Target
  const rid = get('xl/workbook.xml')?.match(/<(?:\w+:)?sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  const rel = (get('xl/_rels/workbook.xml.rels')?.match(/<(?:\w+:)?Relationship\b[^>]*>/g) ?? []).find((r) =>
    r.includes(`Id="${rid}"`)
  );
  const target = rel?.match(/Target="([^"]+)"/)?.[1]?.replace(/^\/?(xl\/)?/, '');
  const first = Object.keys(files).filter((k) => /worksheets\//i.test(k)).sort()[0];
  const xml = (target && get(`xl/${target}`)) || (first && strFromU8(files[first]));
  if (!xml) throw new Error('엑셀 안에서 시트를 찾지 못했어요');

  const shared: string[] = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) {
    const re = /<(?:\w+:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g;
    for (let m = re.exec(ss); m; m = re.exec(ss)) shared.push(m[1] ? textOf(m[1]) : '');
  }

  const rows: Sheet = [];
  const rowRe = /<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g;
  for (let r = rowRe.exec(xml); r; r = rowRe.exec(xml)) {
    const row: Cell[] = [];
    const cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    for (let c = cellRe.exec(r[1] ?? ''); c; c = cellRe.exec(r[1] ?? '')) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = c[1].match(/\bt="(\w+)"/)?.[1];
      const at = ref ? columnOf(ref) : row.length;
      while (row.length < at) row.push('');
      const body = c[2] ?? '';
      if (type === 'inlineStr') {
        row[at] = textOf(body);
        continue;
      }
      const v = body.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      if (v === undefined) row[at] = '';
      else if (type === 's') row[at] = shared[Number(v)] ?? '';
      else if (type === 'str' || type === 'e') row[at] = unescapeXml(v);
      else {
        const n = Number(v);
        // 옵션 ID 처럼 긴 숫자가 반올림되지 않게, 정수로 정확히 안 떨어지면 글자로 둔다
        row[at] = Number.isFinite(n) && (Number.isSafeInteger(n) || !/^\d{16,}$/.test(v)) ? n : v;
      }
    }
    rows.push(row);
  }
  return rows;
}

function readCsv(text: string): Sheet {
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.indexOf('\n') + 1 || undefined);
  const sep = (head.match(/\t/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? '\t' : ',';
  const rows: Sheet = [];
  let row: Cell[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cur);
      cur = '';
    } else if (ch === '\n') {
      row.push(cur.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cur = '';
    } else cur += ch;
  }
  if (cur || row.length) {
    row.push(cur.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

export async function readSheet(file: File): Promise<Sheet> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf;
  if (isOle) {
    throw new Error('암호가 걸렸거나 옛날 형식(.xls)인 파일이에요. 엑셀에서 열어 「다른 이름으로 저장 → .xlsx」로 다시 저장해 주세요');
  }
  if (isZip) return readXlsx(bytes);
  // 한글 CSV 는 UTF-8 이 아니면 대부분 EUC-KR
  try {
    return readCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return readCsv(new TextDecoder('euc-kr').decode(bytes));
  }
}

/** 값만 있는 .xlsx 만들기. 옵션 ID 는 엑셀이 지수로 바꾸지 않게 글자로 넣는다 */
export function makeXlsx(rows: Cell[][]): Uint8Array {
  const esc = (v: Cell) => String(v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const cell = (v: Cell, c: number, r: number) => {
    const ref = `r="${String.fromCharCode(65 + c)}${r + 1}"`; // 26칸 안에서만 쓴다
    return typeof v === 'number' ? `<c ${ref}><v>${v}</v></c>` : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = 'http://schemas.openxmlformats.org';
  return zipSync({
    '[Content_Types].xml': strToU8(
      `${xml}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
    ),
    '_rels/.rels': strToU8(`${xml}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${xml}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${xml}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`${xml}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, c, r)).join('')}</row>`).join('')}</sheetData></worksheet>`),
  });
}
