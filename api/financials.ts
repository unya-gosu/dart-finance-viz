import type { VercelRequest, VercelResponse } from '@vercel/node';
import { parseKoreanAmount } from './_lib/amount';
import { loadProjectDotenv } from './_lib/loadDotenv';

loadProjectDotenv();

const OPENDART_URL = 'https://opendart.fss.or.kr/api/fnlttSinglAcnt.json';

type DartRow = Record<string, string | undefined>;

/** OpenDART 고유번호 8자리. XML/JSON에서 앞 0이 빠진 경우 보정 */
function normalizeCorpCode(raw: string): string {
  const d = raw.trim().replace(/\D/g, '');
  if (d.length >= 8) return d.slice(-8);
  if (d.length > 0) return d.padStart(8, '0');
  return raw.trim();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: '허용되지 않는 메서드입니다.' });
  }

  const key = process.env.OPENDART_API_KEY?.trim();
  if (!key) {
    return res.status(503).json({
      error: 'OpenDART API 키가 설정되지 않았습니다. OPENDART_API_KEY 환경 변수를 설정하세요.',
    });
  }

  const corp_code_raw = typeof req.query.corp_code === 'string' ? req.query.corp_code.trim() : '';
  const corp_code = corp_code_raw ? normalizeCorpCode(corp_code_raw) : '';
  const bsns_year = typeof req.query.bsns_year === 'string' ? req.query.bsns_year.trim() : '';
  const reprt_code = typeof req.query.reprt_code === 'string' ? req.query.reprt_code.trim() : '';

  if (!corp_code || !bsns_year || !reprt_code) {
    return res.status(400).json({
      error: 'corp_code, bsns_year, reprt_code 쿼리가 모두 필요합니다.',
    });
  }

  const params = new URLSearchParams({
    crtfc_key: key,
    corp_code,
    bsns_year,
    reprt_code,
  });

  let dartRes: Response;
  try {
    dartRes = await fetch(`${OPENDART_URL}?${params.toString()}`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : '네트워크 오류';
    return res.status(502).json({ error: `OpenDART 요청 실패: ${msg}` });
  }

  const text = await dartRes.text();
  let body: { status?: string; message?: string; list?: DartRow | DartRow[] };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return res.status(502).json({ error: 'OpenDART 응답을 JSON으로 파싱할 수 없습니다.' });
  }

  if (body.status !== '000') {
    return res.status(200).json({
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

  return res.status(200).json({
    ok: true,
    dartStatus: body.status,
    message: body.message,
    list,
  });
}
