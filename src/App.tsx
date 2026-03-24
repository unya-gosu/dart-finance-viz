import { useCallback, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type CorpHit = { corp_code: string; corp_name: string; stock_code: string };

type FinRow = {
  rcept_no?: string;
  account_nm: string;
  fs_div: string;
  fs_nm: string;
  sj_div: string;
  sj_nm: string;
  thstrm_amount: string;
  thstrm_amount_num: number | null;
  frmtrm_amount: string;
  frmtrm_amount_num: number | null;
  currency: string;
};

const REPRT_OPTIONS = [
  { value: '11011', label: '사업보고서' },
  { value: '11012', label: '반기보고서' },
  { value: '11013', label: '1분기보고서' },
  { value: '11014', label: '3분기보고서' },
];

function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return '';
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(n / 1e12).toFixed(2)}조`;
  if (abs >= 1e8) return `${(n / 1e8).toFixed(2)}억`;
  if (abs >= 1e4) return `${(n / 1e4).toFixed(1)}만`;
  return n.toLocaleString('ko-KR');
}

export default function App() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<CorpHit[]>([]);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const [selected, setSelected] = useState<CorpHit | null>(null);
  const [year, setYear] = useState('2023');
  const [reprt, setReprt] = useState('11011');

  const [fsDiv, setFsDiv] = useState<'CFS' | 'OFS'>('CFS');
  const [sjDiv, setSjDiv] = useState<'BS' | 'IS'>('BS');

  const [finLoading, setFinLoading] = useState(false);
  const [finErr, setFinErr] = useState<string | null>(null);
  const [finRows, setFinRows] = useState<FinRow[]>([]);
  const [dartMsg, setDartMsg] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<string | null>(null);
  const [analysisModel, setAnalysisModel] = useState<string | null>(null);
  const [analyzeErr, setAnalyzeErr] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const search = useCallback(async () => {
    setSearchErr(null);
    setHits([]);
    const t = q.trim();
    if (!t) {
      setSearchErr('회사명 또는 종목코드를 입력하세요.');
      return;
    }
    setSearching(true);
    try {
      const r = await fetch(`/api/corps/search?q=${encodeURIComponent(t)}`);
      const data = (await r.json()) as { results?: CorpHit[]; error?: string };
      if (!r.ok) {
        setSearchErr(data.error ?? `검색 실패 (${r.status})`);
        return;
      }
      setHits(data.results ?? []);
      if (!data.results?.length) setSearchErr('검색 결과가 없습니다.');
    } catch {
      setSearchErr('검색 요청에 실패했습니다. vercel dev 또는 API 프록시를 확인하세요.');
    } finally {
      setSearching(false);
    }
  }, [q]);

  const loadFinancials = useCallback(async () => {
    if (!selected) return;
    setFinErr(null);
    setDartMsg(null);
    setFinRows([]);
    setAnalysis(null);
    setAnalyzeErr(null);
    setFinLoading(true);
    try {
      const params = new URLSearchParams({
        corp_code: selected.corp_code,
        bsns_year: year.trim(),
        reprt_code: reprt,
      });
      const r = await fetch(`/api/financials?${params}`);
      const data = (await r.json()) as {
        ok?: boolean;
        message?: string;
        dartStatus?: string | null;
        list?: FinRow[];
        error?: string;
      };
      if (!r.ok) {
        setFinErr(data.error ?? `조회 실패 (${r.status})`);
        return;
      }
      if (data.ok === false) {
        let msg = data.message ?? 'OpenDART 오류';
        if (data.dartStatus === '013') {
          msg +=
            ' 사업연도(공시가 올라온 해)·보고서 종류를 바꿔 보세요. 회사는 목록에서 다시 선택하면 고유번호가 올바르게 잡힙니다.';
        }
        setDartMsg(msg);
        return;
      }
      setFinRows(data.list ?? []);
      if (!data.list?.length) setDartMsg('조회된 데이터가 없습니다.');
    } catch {
      setFinErr('재무 정보 요청에 실패했습니다.');
    } finally {
      setFinLoading(false);
    }
  }, [selected, year, reprt]);

  const filteredRows = useMemo(() => {
    return finRows.filter((row) => row.fs_div === fsDiv && row.sj_div === sjDiv);
  }, [finRows, fsDiv, sjDiv]);

  const chartData = useMemo(() => {
    return filteredRows
      .filter(
        (row) =>
          row.thstrm_amount_num != null ||
          row.frmtrm_amount_num != null,
      )
      .map((row) => ({
        name:
          row.account_nm.length > 10
            ? `${row.account_nm.slice(0, 9)}…`
            : row.account_nm,
        fullName: row.account_nm,
        당기: row.thstrm_amount_num ?? 0,
        전기: row.frmtrm_amount_num ?? 0,
      }));
  }, [filteredRows]);

  const rceptNo = finRows[0]?.rcept_no ?? '';

  const runAnalyze = useCallback(async () => {
    if (!selected || filteredRows.length === 0) return;
    setAnalyzeErr(null);
    setAnalysis(null);
    setAnalyzing(true);
    const reprtLabel = REPRT_OPTIONS.find((o) => o.value === reprt)?.label ?? reprt;
    const rows = filteredRows.map((row) => ({
      account_nm: row.account_nm,
      fs_div: row.fs_div,
      sj_div: row.sj_div,
      thstrm_amount: row.thstrm_amount,
      frmtrm_amount: row.frmtrm_amount,
      currency: row.currency,
    }));
    try {
      const r = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          corpName: selected.corp_name,
          corpCode: selected.corp_code,
          bsnsYear: year,
          reprtLabel,
          rows,
        }),
      });
      const data = (await r.json()) as { analysis?: string; model?: string; error?: string };
      if (!r.ok) {
        setAnalyzeErr(data.error ?? `분석 실패 (${r.status})`);
        return;
      }
      setAnalysis(data.analysis ?? null);
      setAnalysisModel(data.model ?? null);
    } catch {
      setAnalyzeErr('AI 분석 요청에 실패했습니다.');
    } finally {
      setAnalyzing(false);
    }
  }, [selected, filteredRows, year, reprt]);

  return (
    <>
      <h1>DART 재무 검색 · 시각화 · AI 해설</h1>
      <p className="sub">
        공시 고유번호로 OpenDART 단일회사 주요계정을 조회하고, 차트와 쉬운 설명을 확인합니다.
      </p>

      <section className="card">
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.1rem' }}>1. 회사 검색</h2>
        <div className="row">
          <div className="field">
            <label htmlFor="q">회사명 / 종목코드 / 고유번호</label>
            <input
              id="q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && search()}
              placeholder="예: 삼성전자"
            />
          </div>
          <button type="button" disabled={searching} onClick={search}>
            {searching ? '검색 중…' : '검색'}
          </button>
        </div>
        {searchErr && <p className="error">{searchErr}</p>}
        {hits.length > 0 && (
          <ul className="search-results">
            {hits.map((h) => (
              <li
                key={h.corp_code}
                className={selected?.corp_code === h.corp_code ? 'active' : ''}
                onClick={() => {
                  setSelected(h);
                  setFinRows([]);
                  setDartMsg(null);
                  setFinErr(null);
                  setAnalysis(null);
                }}
              >
                <strong>{h.corp_name}</strong>
                <span style={{ color: 'var(--muted)', marginLeft: 8 }}>
                  고유번호 {h.corp_code}
                  {h.stock_code ? ` · 종목 ${h.stock_code}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.1rem' }}>2. 기간 · 보고서</h2>
        <div className="row">
          <div className="field">
            <label htmlFor="year">사업연도 (2015 이후)</label>
            <input
              id="year"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="2023"
            />
          </div>
          <div className="field">
            <label htmlFor="reprt">보고서</label>
            <select
              id="reprt"
              value={reprt}
              onChange={(e) => setReprt(e.target.value)}
            >
              {REPRT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <button type="button" disabled={!selected || finLoading} onClick={loadFinancials}>
            {finLoading ? '불러오는 중…' : '재무 조회'}
          </button>
        </div>
        {!selected && (
          <p className="error" style={{ color: 'var(--muted)' }}>
            위에서 회사를 먼저 선택하세요.
          </p>
        )}
        {finErr && <p className="error">{finErr}</p>}
        {dartMsg && <p className="error">{dartMsg}</p>}
        {rceptNo ? (
          <p style={{ marginTop: '0.75rem', fontSize: '0.9rem' }}>
            <a
              className="dart-link"
              href={`https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${rceptNo}`}
              target="_blank"
              rel="noreferrer"
            >
              DART 공시 뷰어 열기 (접수번호 {rceptNo})
            </a>
          </p>
        ) : null}
      </section>

      {finRows.length > 0 && (
        <section className="card">
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1.1rem' }}>3. 시각화</h2>
          <div className="toggles">
            <span style={{ alignSelf: 'center', color: 'var(--muted)', fontSize: '0.85rem' }}>
              재무제표 구분
            </span>
            <button
              type="button"
              className={fsDiv === 'CFS' ? 'on' : ''}
              onClick={() => setFsDiv('CFS')}
            >
              연결 (CFS)
            </button>
            <button
              type="button"
              className={fsDiv === 'OFS' ? 'on' : ''}
              onClick={() => setFsDiv('OFS')}
            >
              개별 (OFS)
            </button>
          </div>
          <div className="toggles">
            <span style={{ alignSelf: 'center', color: 'var(--muted)', fontSize: '0.85rem' }}>
              표 목록
            </span>
            <button
              type="button"
              className={sjDiv === 'BS' ? 'on' : ''}
              onClick={() => setSjDiv('BS')}
            >
              재무상태표 (BS)
            </button>
            <button
              type="button"
              className={sjDiv === 'IS' ? 'on' : ''}
              onClick={() => setSjDiv('IS')}
            >
              손익계산서 (IS)
            </button>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
            {filteredRows[0]?.fs_nm ?? ''} · {filteredRows[0]?.sj_nm ?? ''} — 당기 vs 전기 (원)
          </p>
          {chartData.length === 0 ? (
            <p className="error">이 구간에 표시할 숫자 데이터가 없습니다.</p>
          ) : (
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 48 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    interval={0}
                    angle={-28}
                    textAnchor="end"
                    height={70}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompact(Number(v))}
                    tick={{ fill: 'var(--muted)', fontSize: 11 }}
                    width={72}
                  />
                  <Tooltip
                    formatter={(value: number) => formatCompact(value)}
                    labelFormatter={(_, payload) =>
                      (payload?.[0]?.payload as { fullName?: string })?.fullName ?? ''
                    }
                  />
                  <Legend />
                  <Bar dataKey="당기" fill="#3b82f6" />
                  <Bar dataKey="전기" fill="#94a3b8" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div style={{ marginTop: '1.25rem' }}>
            <button type="button" disabled={analyzing} onClick={runAnalyze}>
              {analyzing ? '분석 중…' : 'AI로 쉽게 해설'}
            </button>
            {analysisModel && (
              <span style={{ marginLeft: 12, color: 'var(--muted)', fontSize: '0.85rem' }}>
                모델: {analysisModel}
              </span>
            )}
          </div>
          {analyzeErr && <p className="error">{analyzeErr}</p>}
          {analysis && (
            <div className="analysis" style={{ marginTop: '1rem' }}>
              {analysis}
            </div>
          )}
        </section>
      )}
    </>
  );
}
