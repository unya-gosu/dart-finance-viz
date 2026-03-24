/**
 * Vercel 로그인 없이 로컬에서 /api 를 제공합니다. Vite 프록시(3000) 대상.
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const corpsPath = join(root, 'api', 'data', 'corps.json');

const LIMIT = 50;
const OPENDART_URL = 'https://opendart.fss.or.kr/api/fnlttSinglAcnt.json';
const DEFAULT_MODEL = 'gpt-4o-mini';

function loadEnvFiles() {
  const load = (file) => {
    if (!existsSync(file)) return;
    dotenv.config({ path: file, override: true });
  };
  load(join(root, '.env'));
  load(join(root, '.env.local'));
  if (process.cwd() !== root) {
    load(join(process.cwd(), '.env'));
    load(join(process.cwd(), '.env.local'));
  }
  const dart = Boolean(process.env.OPENDART_API_KEY?.trim());
  const oai = Boolean(process.env.OPENAI_API_KEY?.trim());
  console.log(
    `[local-api] OPENDART_API_KEY=${dart ? '로드됨' : '없음'}, OPENAI_API_KEY=${oai ? '로드됨' : '없음'}`,
  );
  if (!dart) {
    console.warn(`[local-api] 키를 넣은 뒤 서버를 재시작하세요. 기대 경로: ${join(root, '.env.local')}`);
  }
}

function normalizeCorpCode(raw) {
  const d = String(raw ?? '')
    .trim()
    .replace(/\D/g, '');
  if (d.length >= 8) return d.slice(-8);
  if (d.length > 0) return d.padStart(8, '0');
  return String(raw ?? '').trim();
}

function parseKoreanAmount(raw) {
  if (raw == null || raw === '') return null;
  const s = String(raw).replace(/,/g, '').replace(/\s/g, '').trim();
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf-8'),
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf-8');
}

function parseQuery(url) {
  const q = url.split('?')[1] ?? '';
  const out = new URLSearchParams(q);
  return out;
}

function handleSearch(url, res) {
  const q = parseQuery(url).get('q')?.trim() ?? '';
  if (!q) {
    return sendJson(res, 400, { error: '검색어 q가 필요합니다.' });
  }
  if (!existsSync(corpsPath)) {
    return sendJson(res, 503, {
      error:
        '회사 목록 파일이 없습니다. data/corp.xml을 넣은 뒤 npm run build:corp-index를 실행하세요.',
    });
  }
  let corps;
  try {
    corps = JSON.parse(readFileSync(corpsPath, 'utf-8'));
  } catch {
    return sendJson(res, 503, { error: '회사 목록을 읽을 수 없습니다.' });
  }
  const ql = q.toLowerCase();
  const digits = q.replace(/\D/g, '');
  const matches = corps.filter((c) => {
    if (c.corp_name.toLowerCase().includes(ql)) return true;
    if (digits.length >= 4 && c.stock_code && String(c.stock_code).includes(digits))
      return true;
    if (q.length >= 4 && String(c.corp_code).includes(q)) return true;
    return false;
  });
  return sendJson(res, 200, { results: matches.slice(0, LIMIT) });
}

async function handleFinancials(url, res) {
  const key = process.env.OPENDART_API_KEY?.trim();
  if (!key) {
    return sendJson(res, 503, {
      error:
        'OpenDART API 키가 설정되지 않았습니다. OPENDART_API_KEY 환경 변수를 설정하세요.',
    });
  }
  const sp = parseQuery(url);
  const corp_raw = sp.get('corp_code')?.trim() ?? '';
  const corp_code = corp_raw ? normalizeCorpCode(corp_raw) : '';
  const bsns_year = sp.get('bsns_year')?.trim() ?? '';
  const reprt_code = sp.get('reprt_code')?.trim() ?? '';
  if (!corp_code || !bsns_year || !reprt_code) {
    return sendJson(res, 400, {
      error: 'corp_code, bsns_year, reprt_code 쿼리가 모두 필요합니다.',
    });
  }
  const params = new URLSearchParams({
    crtfc_key: key,
    corp_code,
    bsns_year,
    reprt_code,
  });
  let dartRes;
  try {
    dartRes = await fetch(`${OPENDART_URL}?${params.toString()}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : '네트워크 오류';
    return sendJson(res, 502, { error: `OpenDART 요청 실패: ${msg}` });
  }
  const text = await dartRes.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return sendJson(res, 502, { error: 'OpenDART 응답을 JSON으로 파싱할 수 없습니다.' });
  }
  if (body.status !== '000') {
    return sendJson(res, 200, {
      ok: false,
      dartStatus: body.status ?? null,
      message: body.message ?? '알 수 없는 오류',
      list: [],
    });
  }
  const rawList = body.list;
  const rows = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];
  const list = rows.map((row) => ({
    rcept_no: row.rcept_no ?? '',
    bsns_year: row.bsns_year ?? '',
    stock_code: row.stock_code ?? '',
    reprt_code: row.reprt_code ?? '',
    account_nm: row.account_nm ?? '',
    fs_div: row.fs_div ?? '',
    fs_nm: row.fs_nm ?? '',
    sj_div: row.sj_div ?? '',
    sj_nm: row.sj_nm ?? '',
    thstrm_nm: row.thstrm_nm ?? '',
    thstrm_dt: row.thstrm_dt ?? '',
    thstrm_amount: row.thstrm_amount ?? '',
    thstrm_amount_num: parseKoreanAmount(row.thstrm_amount),
    frmtrm_nm: row.frmtrm_nm ?? '',
    frmtrm_dt: row.frmtrm_dt ?? '',
    frmtrm_amount: row.frmtrm_amount ?? '',
    frmtrm_amount_num: parseKoreanAmount(row.frmtrm_amount),
    bfefrmtrm_nm: row.bfefrmtrm_nm ?? '',
    bfefrmtrm_dt: row.bfefrmtrm_dt ?? '',
    bfefrmtrm_amount: row.bfefrmtrm_amount ?? '',
    bfefrmtrm_amount_num: parseKoreanAmount(row.bfefrmtrm_amount),
    ord: row.ord ?? '',
    currency: row.currency ?? '',
  }));
  return sendJson(res, 200, {
    ok: true,
    dartStatus: body.status,
    message: body.message,
    list,
  });
}

async function handleAnalyze(req, res) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return sendJson(res, 503, {
      error:
        'OpenAI API 키가 설정되지 않았습니다. OPENAI_API_KEY 환경 변수를 설정하세요.',
    });
  }
  let raw;
  try {
    raw = await readBody(req);
    const payload = JSON.parse(raw || '{}');
    const rows = Array.isArray(payload.rows) ? payload.rows : [];
    if (rows.length === 0) {
      return sendJson(res, 400, { error: '분석할 재무 행(rows)이 없습니다.' });
    }
    const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_MODEL;
    const system = `당신은 금융 교육을 돕는 조력자입니다. 전자공시(DART)에 공개된 재무 숫자를 바탕으로, 비전문가도 이해할 수 있게 한국어로 설명합니다.
- 투자 매수·매도 권유나 단정적 예측은 하지 마세요.
- 출처가 DART 공시임을 한 번 언급하세요.
- 문단과 글머리 기호를 활용해 읽기 쉽게 작성하세요.`;
    const userContent = JSON.stringify(
      {
        회사명: payload.corpName ?? null,
        고유번호: payload.corpCode ?? null,
        사업연도: payload.bsnsYear ?? null,
        보고서: payload.reprtLabel ?? null,
        계정목록: rows.slice(0, 80),
      },
      null,
      2,
    );
    let openaiRes;
    try {
      openaiRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content: `아래 JSON은 사용자가 방금 조회한 실제 공시 재무 항목입니다. 숫자의 의미와 전기 대비 변화가 있으면 쉽게 풀어 설명해 주세요.\n\n${userContent}`,
            },
          ],
        }),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : '네트워크 오류';
      return sendJson(res, 502, { error: `OpenAI 요청 실패: ${msg}` });
    }
    const data = await openaiRes.json();
    if (!openaiRes.ok) {
      const errMsg = data.error?.message ?? `OpenAI HTTP ${openaiRes.status}`;
      return sendJson(res, 502, { error: errMsg });
    }
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return sendJson(res, 502, { error: 'OpenAI 응답에 본문이 없습니다.' });
    }
    return sendJson(res, 200, { analysis: text, model });
  } catch {
    return sendJson(res, 400, { error: 'JSON 본문이 올바르지 않습니다.' });
  }
}

loadEnvFiles();

const server = createServer(async (req, res) => {
  const url = req.url ?? '/';
  if (!url.startsWith('/api')) {
    res.writeHead(404);
    return res.end();
  }
  try {
    if (req.method === 'GET' && url.startsWith('/api/corps/search')) {
      return handleSearch(url, res);
    }
    if (req.method === 'GET' && url.startsWith('/api/financials')) {
      return await handleFinancials(url, res);
    }
    if (req.method === 'POST' && url.startsWith('/api/analyze')) {
      return await handleAnalyze(req, res);
    }
    return sendJson(res, 404, { error: '알 수 없는 API 경로입니다.' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '서버 오류';
    return sendJson(res, 500, { error: msg });
  }
});

/** 기본 3040: vercel dev 등이 3000을 쓰면 프록시가 잘못된 백엔드로 가며 키 오류가 납니다. */
const PORT = Number(process.env.LOCAL_API_PORT || 3040);
server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `[local-api] http://127.0.0.1:${PORT} ← Vite(5173)가 /api 를 여기로 보냅니다. 3000에 다른 서버가 있어도 무관합니다.`,
  );
});
