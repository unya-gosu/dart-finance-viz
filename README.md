# DART 재무 검색 · 시각화 · AI 해설

React(Vite) 프론트와 Vercel Serverless API로, `corp.xml` 기반 회사 검색 → OpenDART **단일회사 주요계정** 실데이터 → Recharts 시각화 → OpenAI 쉬운 해설까지 제공합니다.

## 준비

1. **회사 목록**: `data/corp.xml`에 DART 고유번호 XML을 두세요. (빌드 시 `api/data/corps.json`으로 인덱싱됩니다.)
2. **환경 변수** (로컬은 `.env.local`, Vercel은 대시보드):

| 변수 | 설명 |
|------|------|
| `OPENDART_API_KEY` | OpenDART 인증키(40자) |
| `OPENAI_API_KEY` | OpenAI API 키 |
| `OPENAI_MODEL` | 선택. 미설정 시 `gpt-4o-mini` |

`.env.example`을 참고하세요. 키는 저장소에 커밋하지 마세요.

## 스크립트

- `npm run build:corp-index` — `data/corp.xml` → `api/data/corps.json`
- `npm run build` — 인덱스 생성 후 Vite 프로덕션 빌드 (`dist/`)
- `npm run dev:local` — **추천(로컬)**: 로컬 API(`scripts/local-api.mjs`, **기본 포트 3040**) + Vite(5173). `vercel dev`가 3000을 쓰는 경우와 겹치지 않게 하려고 3040을 씁니다. Vite는 `loadEnv`로 `.env.local`의 `LOCAL_API_PORT`와 동일한 포트로 프록시합니다.
- `npm run dev` — **`vercel dev`** (프론트 + `/api` 함께). [Vercel CLI](https://vercel.com/docs/cli) 및 최초 로그인 필요
- `npm run dev:vite` — Vite만 (이때 `/api`는 프록시 대상 `127.0.0.1:3000`에 서버가 있어야 함)

## Vercel 배포

- 프로젝트 연결 후 위 환경 변수 설정
- `data/corp.xml`이 없으면 인덱스가 빈 배열이 됩니다. CI/배포 파이프라인에서 파일을 포함하거나, 빌드 전에 업로드하세요.

## API

- `GET /api/corps/search?q=` — 회사명·종목·고유번호 부분 검색 (최대 50건)
- `GET /api/financials?corp_code=&bsns_year=&reprt_code=` — OpenDART `fnlttSinglAcnt.json` 프록시
- `POST /api/analyze` — 본문 JSON: `corpName`, `corpCode`, `bsnsYear`, `reprtLabel`, `rows[]`
