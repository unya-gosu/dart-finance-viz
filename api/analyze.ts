import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadProjectDotenv } from './_lib/loadDotenv';

loadProjectDotenv();

const DEFAULT_MODEL = 'gpt-4o-mini';

type AnalyzeBody = {
  corpName?: string;
  corpCode?: string;
  bsnsYear?: string;
  reprtLabel?: string;
  rows?: Array<{
    account_nm: string;
    fs_div: string;
    sj_div: string;
    thstrm_amount: string;
    frmtrm_amount: string;
    currency?: string;
  }>;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: '허용되지 않는 메서드입니다.' });
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({
      error: 'OpenAI API 키가 설정되지 않았습니다. OPENAI_API_KEY 환경 변수를 설정하세요.',
    });
  }

  let payload: AnalyzeBody;
  try {
    payload =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as AnalyzeBody)
        : (req.body as AnalyzeBody);
  } catch {
    return res.status(400).json({ error: 'JSON 본문이 올바르지 않습니다.' });
  }

  const rows = Array.isArray(payload.rows) ? payload.rows : [];
  if (rows.length === 0) {
    return res.status(400).json({ error: '분석할 재무 행(rows)이 없습니다.' });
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

  let openaiRes: Response;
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
    return res.status(502).json({ error: `OpenAI 요청 실패: ${msg}` });
  }

  const data = (await openaiRes.json()) as {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  };

  if (!openaiRes.ok) {
    const errMsg = data.error?.message ?? `OpenAI HTTP ${openaiRes.status}`;
    return res.status(502).json({ error: errMsg });
  }

  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    return res.status(502).json({ error: 'OpenAI 응답에 본문이 없습니다.' });
  }

  return res.status(200).json({ analysis: text, model });
}
