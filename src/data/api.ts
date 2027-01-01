/** Talks to the server. Errors carry the server's own message, and the field each problem belongs to. */
import type { TableName } from '@/domain/tables'
import type { AppSettings } from '@/config/settings'
import type { ShortageCause } from '@/domain/types'

export class ApiError extends Error { constructor(message: string, readonly status: number, readonly fields?: Record<string, string>) { super(message) } }
let onSignedOut = () => {}; let refresh: () => Promise<unknown> = async () => {}
export const setSignedOut = (f: () => void) => { onSignedOut = f }
/** The data provider registers itself here, so a page shows the saved change before it says "saved". */
export const setRefresh = (f: () => Promise<unknown>) => { refresh = f }

export async function request<R = any>(path: string, body?: unknown): Promise<R> {
  // Left out of every other build.
  if (import.meta.env.MODE === 'demo') {
    const { handle } = await import('@/demo/backend')
    try { return await handle(path, body) } catch (e) { const x = e as Partial<ApiError>; if (!x.status) console.error(e); if (x.status === 401) onSignedOut(); throw new ApiError(x.status ? x.message! : 'Something went wrong in the demo. Reload the page to start again.', x.status ?? 500, x.fields) }
  }
  let r: Response
  try { r = await fetch('/api/' + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) } catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0) }
  const x = await r.json().catch(() => null)
  if (!r.ok || !x) { const e = new ApiError(x?.error ?? 'The server did not answer properly. Try again in a minute.', r.status, x?.fields); if (r.status === 401 && path !== 'sign-in') onSignedOut(); throw e }
  return x
}
async function run<R = void>(name: string, body: unknown): Promise<R> { const { result } = await request<{ result: R }>('do/' + name, body); await refresh().catch(() => {}); return result }

export const saveRecord = (table: TableName, values: Record<string, unknown>, prev?: { id: string; updatedAt?: string }) => run<Record<string, any>>('save', { table, values, id: prev?.id, expected: prev?.updatedAt })
export const deleteRecord = (table: TableName, id: string) => run('delete', { table, id })
export const approveTrip = (id: string) => run('approveTrip', { id })
export const cancelTrip = (id: string, reason: string) => run('cancelTrip', { id, reason })
export const dispatchTrip = (id: string, loadedQty: number) => run('dispatchTrip', { id, loadedQty: loadedQty || 0 })
export const moveTrip = (id: string, to: 'In Transit' | 'Delayed', reason: string) => run('moveTrip', { id, to, reason })
export const closeInvestigation = (id: string, outcome: string) => run('closeInvestigation', { id, outcome })
export const recordDelivery = (id: string, x: { loadedQty?: number; deliveredQty: number; deliveredAt: string; delayReason: string }) => run('recordDelivery', { id, ...x, loadedQty: x.loadedQty || undefined, deliveredQty: Number.isNaN(x.deliveredQty) ? -1 : x.deliveredQty })
export const reconcile = (id: string, x: { cause: ShortageCause | ''; note: string; approve: boolean }) => run<string>('reconcile', { id, ...x })
export const saveSettings = (settings: AppSettings) => run('settings', { settings })
export const resetData = (preset: string) => run('reset', { preset })
export const passwordLink = (id: string) => run<{ token: string; expires: number }>('passwordLink', { id })
