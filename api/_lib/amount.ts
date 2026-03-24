export function parseKoreanAmount(raw: string | undefined | null): number | null {
  if (raw == null || raw === '') return null;
  const s = String(raw).replace(/,/g, '').replace(/\s/g, '').trim();
  if (s === '' || s === '-') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
