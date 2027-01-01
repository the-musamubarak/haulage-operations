export const DAY = 86_400_000
export const HOUR = 3_600_000
export function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371, rad = Math.PI / 180
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
export const iso = (ms: number) => new Date(ms).toISOString()
export const fmtNum = (n: number, d = 0) => n.toLocaleString('en-NG', { maximumFractionDigits: d, minimumFractionDigits: d })
/** A rate with nothing to measure is shown as a dash, never as 0%. */
export const fmtPct = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(1) + '%')
export const fmtNaira = (n: number) => '₦' + (Math.abs(n) >= 1e9 ? (n / 1e9).toFixed(2) + 'bn' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + 'm' : Math.round(n).toLocaleString('en-NG'))
export const fmtNairaFull = (n: number) => '₦' + Math.round(n).toLocaleString('en-NG')
const WAT = { timeZone: 'Africa/Lagos' } as const
export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-GB', { ...WAT, day: '2-digit', month: 'short', year: 'numeric' }) : '—')
export const fmtDateTime = (s?: string | null) => (s ? new Date(s).toLocaleString('en-GB', { ...WAT, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—')
/** Calendar day in Lagos (UTC+1 all year), whatever the time zone of the computer. */
export const lagosDay = (t: string | number) => new Date(new Date(t).getTime() + HOUR).toISOString().slice(0, 10)
export const fmtDay = (t: number) => new Date(t).toLocaleDateString('en-GB', { ...WAT, day: 'numeric', month: 'short' })
export const monthLabel = (k: string) => new Date(k + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
export function groupBy<T>(arr: T[], f: (t: T) => string) { const m = new Map<string, T[]>(); for (const x of arr) { const k = f(x); (m.get(k) ?? m.set(k, []).get(k)!).push(x) } return m }
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0)
export const pct = (n: number, d: number) => (d ? (n / d) * 100 : 0)
/** Dates go out in Lagos time in a form Excel sorts correctly. */
const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/
function cell(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  let s = Array.isArray(v) ? v.join('; ') : String(v); if (s === '—') return ''
  if (ISO.test(s)) return new Date(new Date(s).getTime() + HOUR).toISOString().slice(0, 16).replace('T', ' ')
  // Text that starts like a formula would be run by Excel, so it is marked as text.
  if (/^[\s]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
/** The first character tells Excel the file is UTF-8, so the naira sign and arrows survive. */
export function toCSV(rows: Record<string, unknown>[]) {
  if (!rows.length) return ''
  const keys = Object.keys(rows[0]); return '\uFEFF' + [keys.map(cell).join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n') + '\r\n'
}
export function download(name: string, text: string, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}
