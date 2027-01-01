import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { request, setRefresh } from './api'
import { TABLES } from '@/domain/tables'
import { DEFAULT_SETTINGS, type AppSettings } from '@/config/settings'
import { withTolerance } from '@/domain/variance'
import { riskLevel } from '@/config/settings'
import type * as T from '@/domain/types'

export interface Data {
  depots: T.Depot[]; clients: T.Client[]; vehicles: T.Vehicle[]; drivers: T.Driver[]; trips: T.Trip[]; deliveries: T.Delivery[]
  faults: T.Fault[]; theft: T.TheftReport[]; incidents: T.Incident[]; risks: T.Risk[]; actions: T.Action[]
  compliance: T.ComplianceDoc[]; maintenance: T.Maintenance[]; users: T.AppUser[]; audit: T.AuditLog[]; settings: AppSettings
  now: number
  lookup: { depot: (id?: string | null) => string; vehicle: (id?: string | null) => string; driver: (id?: string | null) => string; client: (id?: string | null) => string }
}
const Ctx = createContext<Data | null>(null); const LiveCtx = createContext(false)
interface Feed { epoch: string; rev: number; all: boolean; rows: Record<string, any[]>; gone: Record<string, string[]> }

function assemble(store: Record<string, Map<string, any>>) {
  const o: any = {}; for (const n of TABLES) o[n] = [...store[n].values()]
  o.settings = { ...DEFAULT_SETTINGS, ...store.meta.get('settings')?.value }
  // Derived from the current settings on every read, so stored copies can never disagree with Settings.
  o.deliveries = o.deliveries.map((x: T.Delivery) => withTolerance(x, o.settings.shortageTolerancePct))
  o.risks = o.risks.map((r: T.Risk) => ({ ...r, level: riskLevel(r.residual, o.settings.riskBands) }))
  return o as Omit<Data, 'lookup' | 'now'>
}
const EVERY = 15_000
/** Keeps a copy of the server's records: everything once, then only the changes. */
export function DataProvider({ children }: { children: ReactNode }) {
  const [raw, setRaw] = useState<Omit<Data, 'lookup' | 'now'> | null>(null); const [err, setErr] = useState(''); const [live, setLive] = useState(false)
  useEffect(() => {
    const store: Record<string, Map<string, any>> = Object.fromEntries([...TABLES, 'meta'].map(t => [t, new Map()])); let epoch = '', rev = 0, off = false, used = true; let job: Promise<void> | null = null, again = false
    const pull = async () => {
      const active = used; used = false; const x = await request<Feed>(`data?epoch=${epoch}&since=${rev}${active ? '&active=1' : ''}`); if (off) return
      if (x.all) for (const m of Object.values(store)) m.clear()
      for (const [t, rows] of Object.entries(x.rows)) for (const r of rows) store[t].set(t === 'meta' ? r.key : r.id, r)
      for (const [t, ids] of Object.entries(x.gone)) for (const id of ids) store[t].delete(id)
      const first = !epoch; const news = x.all || x.rev !== rev; epoch = x.epoch; rev = x.rev; setErr(''); if (news || first) setRaw(assemble(store))
    }
    // One request at a time. Asking while one is running runs one more after it, so a save is always included.
    const sync = (): Promise<void> => { if (job) { again = true; return job } return job = (async () => { try { do { again = false; await pull() } while (again && !off) } finally { job = null } })() }
    const quiet = () => { if (!document.hidden) sync().catch(e => { if (!off) setErr((e as Error).message) }) }; const use = () => { used = true }
    // The server says when something was saved. The regular check stays, for networks that block this.
    let line: EventSource | null = null
    const listen = () => { if (import.meta.env.MODE === 'demo') setLive(true); else if (document.hidden) { line?.close(); line = null; setLive(false) } else if ((!line || line.readyState === 2) && typeof EventSource !== 'undefined') { line = new EventSource('/api/live'); line.onmessage = e => { setLive(true); if (Number(e.data) !== rev || !epoch) quiet() }; line.onerror = () => setLive(false) } }
    setRefresh(sync); quiet(); listen(); document.addEventListener('visibilitychange', listen); const again15 = setInterval(listen, EVERY); const i = setInterval(quiet, EVERY); document.addEventListener('visibilitychange', quiet); window.addEventListener('pointerdown', use); window.addEventListener('keydown', use)
    return () => { off = true; line?.close(); clearInterval(again15); document.removeEventListener('visibilitychange', listen); clearInterval(i); setRefresh(async () => {}); document.removeEventListener('visibilitychange', quiet); window.removeEventListener('pointerdown', use); window.removeEventListener('keydown', use) }
  }, [])
  // Keeps delays and expiry dates current on a screen that is left open.
  const [tick, setTick] = useState(0)
  useEffect(() => { const go = () => { if (!document.hidden) setTick(t => t + 1) }; const i = setInterval(go, 300_000); document.addEventListener('visibilitychange', go); return () => { clearInterval(i); document.removeEventListener('visibilitychange', go) } }, [])
  const value = useMemo<Data | null>(() => {
    if (!raw) return null
    const m = <X extends { id: string }>(a: X[]) => new Map(a.map(x => [x.id, x]))
    const dm = m(raw.depots), vm = m(raw.vehicles), rm = m(raw.drivers), cm = m(raw.clients)
    return { ...raw, now: Date.now(), lookup: {
      depot: id => (id && dm.get(id)?.city) || '—', vehicle: id => (id && vm.get(id)?.fleetId) || '—',
      driver: id => (id && rm.get(id)?.name) || '—', client: id => (id && cm.get(id)?.name) || '—' } }
  }, [raw, tick])
  if (!value) return err ? <div className="p-10"><h1 className="text-lg font-semibold">Records could not be loaded</h1><p className="mt-1 text-mute">{err}</p><button className="mt-4 text-brand-600 font-medium" onClick={() => location.reload()}>Try again</button></div> : <div className="p-10"><div className="skeleton h-8 w-64 mb-4" /><div className="skeleton h-40 w-full" /><p className="mt-4 text-mute">Loading records…</p></div>
  return <LiveCtx.Provider value={live && !err}><Ctx.Provider value={value}>{err && <div role="status" className="bg-warn/25 px-4 py-1.5 text-[13px] no-print">Connection lost. What you see may be out of date. Trying again.</div>}{children}</Ctx.Provider></LiveCtx.Provider>
}
export function useData() { const c = useContext(Ctx); if (!c) throw new Error('DataProvider missing'); return c }
/** True while the server is telling this browser about changes as they happen. */
export const useLive = () => useContext(LiveCtx)
