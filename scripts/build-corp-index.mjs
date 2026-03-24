import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const xmlPath = join(root, 'data', 'corp.xml');
const outDir = join(root, 'api', 'data');
const outPath = join(outDir, 'corps.json');

mkdirSync(outDir, { recursive: true });

if (!existsSync(xmlPath)) {
  console.warn('[build-corp-index] data/corp.xml 없음 — 빈 배열로 corps.json 생성');
  writeFileSync(outPath, '[]', 'utf-8');
  process.exit(0);
}

const xml = readFileSync(xmlPath, 'utf-8');
/** parseTagValue: false — 앞자리 0이 있는 고유번호가 숫자로 바뀌면 OpenDART 조회가 실패(013)합니다. */
const parser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
  parseTagValue: false,
});
const doc = parser.parse(xml);
const rawList = doc?.result?.list;
const lists = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];

function normalizeCorpCode(v) {
  const s = String(v ?? '').trim();
  const d = s.replace(/\D/g, '');
  if (d.length >= 8) return d.slice(-8);
  if (d.length > 0) return d.padStart(8, '0');
  return s;
}

function normalizeStockCode(v) {
  const s = String(v ?? '').trim();
  const d = s.replace(/\D/g, '');
  if (d.length >= 6) return d.slice(-6);
  if (d.length > 0) return d.padStart(6, '0');
  return s;
}

const corps = lists
  .map((row) => ({
    corp_code: normalizeCorpCode(row.corp_code),
    corp_name: String(row.corp_name ?? '').trim(),
    stock_code: normalizeStockCode(row.stock_code),
  }))
  .filter((r) => r.corp_code && r.corp_name);

writeFileSync(outPath, JSON.stringify(corps), 'utf-8');
console.log(`[build-corp-index] ${corps.length}건 → ${outPath}`);
