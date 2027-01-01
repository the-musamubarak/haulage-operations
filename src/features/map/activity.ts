/** Works out, in words, what changed between two copies of the records. */
import type { Data } from '@/data/DataContext'
export type Kind = 'vehicle' | 'theft' | 'incident' | 'depot'
export interface Change { key: string; at: number; text: string; detail: string; kind: Kind; /** Record to open on the map. For a vehicle this is the trip. */ id: string; tone: 'move' | 'late' | 'theft' | 'incident' | 'depot' }
type Snap = Pick<Data, 'trips' | 'theft' | 'incidents' | 'depots'>

export function changesBetween(a: Snap, b: Data): Change[] {
  const out: Change[] = []; const add = (c: Omit<Change, 'key' | 'at'>) => out.push({ ...c, key: `${c.kind}${c.id}${b.now}`, at: b.now })
  const diff = <X extends { id: string; updatedAt: string }>(x: X[], y: X[], f: (now: X, was?: X) => void) => { if (x === y) return; const old = new Map(x.map(r => [r.id, r])); for (const r of y) { const p = old.get(r.id); if (p !== r && (!p || p.updatedAt !== r.updatedAt)) f(r, p) } }
  diff(a.trips, b.trips, (t, was) => { const way = `${b.lookup.vehicle(t.vehicleId)}, ${b.lookup.depot(t.depotId)} to ${t.destCity}`
    if (!was) add({ kind: 'vehicle', id: t.id, tone: 'move', text: `${t.tripNo} requested`, detail: way }); else if (was.status !== t.status) add({ kind: 'vehicle', id: t.id, tone: t.status === 'Delayed' ? 'late' : 'move', text: `${t.tripNo}: ${t.status.toLowerCase()}`, detail: way }) })
  diff(a.theft, b.theft, (t, was) => add({ kind: 'theft', id: t.id, tone: 'theft', text: was ? `${t.reportNo} updated: ${t.status.toLowerCase()}` : `${t.reportNo}: ${t.type.toLowerCase()}`, detail: `${t.location}, ${t.state}` }))
  diff(a.incidents, b.incidents, (i, was) => add({ kind: 'incident', id: i.id, tone: 'incident', text: was ? `${i.incidentNo} updated: ${i.status.toLowerCase()}` : `${i.incidentNo}: ${i.title}`, detail: `${i.severity}, ${i.category.toLowerCase()}` }))
  diff(a.depots, b.depots, (x, was) => add({ kind: 'depot', id: x.id, tone: 'depot', text: was ? `${x.name} updated` : `New depot: ${x.name}`, detail: `${x.city}, ${x.status.toLowerCase()}` }))
  return out
}
