import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';

type CorpRow = { corp_code: string; corp_name: string; stock_code: string };

const LIMIT = 50;

export default function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: '허용되지 않는 메서드입니다.' });
  }

  const qRaw = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!qRaw) {
    return res.status(400).json({ error: '검색어 q가 필요합니다.' });
  }

  const path = join(__dirname, '..', 'data', 'corps.json');
  if (!existsSync(path)) {
    return res.status(503).json({
      error:
        '회사 목록 파일이 없습니다. data/corp.xml을 넣은 뒤 npm run build:corp-index를 실행하세요.',
    });
  }

  let corps: CorpRow[];
  try {
    corps = JSON.parse(readFileSync(path, 'utf-8')) as CorpRow[];
  } catch {
    return res.status(503).json({ error: '회사 목록을 읽을 수 없습니다.' });
  }

  const q = qRaw.toLowerCase();
  const digits = qRaw.replace(/\D/g, '');

  const matches = corps.filter((c) => {
    const name = c.corp_name.toLowerCase();
    if (name.includes(q)) return true;
    if (digits.length >= 4 && c.stock_code && c.stock_code.includes(digits)) return true;
    if (qRaw.length >= 4 && c.corp_code.includes(qRaw)) return true;
    return false;
  });

  return res.status(200).json({ results: matches.slice(0, LIMIT) });
}
