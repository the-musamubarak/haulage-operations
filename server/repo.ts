import { db } from './db'
import { RuleError } from './errors'
import type { TableName } from '@/domain/tables'

const NUMBERING: Partial<Record<TableName, [string, string, number]>> = {
  vehicles: ['fleetId', 'TNK-', 4], drivers: ['driverNo', 'DRV-', 4], trips: ['tripNo', 'TRP-', 6], deliveries: ['deliveryNo', 'DLV-', 5], faults: ['faultNo', 'FLT-', 5], theft: ['reportNo', 'FTR-', 4],
  incidents: ['incidentNo', 'INC-' + new Date().getFullYear() + '-', 4], risks: ['riskNo', 'RSK-', 3], actions: ['actionNo', 'CAP-', 4], maintenance: ['workNo', 'MNT-', 5], compliance: ['docNo', 'DOC-', 5],
}
const PREFIX: Record<TableName, string> = { depots: 'dep', clients: 'cli', vehicles: 'veh', drivers: 'drv', trips: 'trp', deliveries: 'del', faults: 'flt', theft: 'thf', incidents: 'inc', risks: 'rsk', actions: 'act', compliance: 'cmp', maintenance: 'mnt', users: 'usr', audit: 'aud' }
/** Records that point at each table. A record with any of these cannot be deleted. */
const REFS: Partial<Record<TableName, [TableName, string][]>> = {
  vehicles: [['trips', 'vehicleId'], ['deliveries', 'vehicleId'], ['faults', 'vehicleId'], ['theft', 'vehicleId'], ['maintenance', 'vehicleId'], ['incidents', 'vehicleId'], ['compliance', 'entityId']],
  drivers: [['vehicles', 'driverId'], ['trips', 'driverId'], ['deliveries', 'driverId'], ['faults', 'driverId'], ['theft', 'driverId'], ['incidents', 'driverId'], ['compliance', 'entityId']],
  depots: [['vehicles', 'depotId'], ['trips', 'depotId'], ['drivers', 'depotId'], ['deliveries', 'depotId'], ['incidents', 'depotId'], ['theft', 'depotId'], ['faults', 'depotId'], ['compliance', 'entityId']],
  clients: [['trips', 'clientId'], ['deliveries', 'clientId']],
  trips: [['deliveries', 'tripId'], ['theft', 'tripId'], ['faults', 'tripId']],
}
/** Personal data: the audit log is visible to roles that may not see these values. */
const HIDDEN = ['phone', 'licenceNo']
type Row = Record<string, any>
const tbl = (t: TableName) => (db as any)[t]
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
const show = (v: unknown) => (v == null || v === '' ? '(empty)' : Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v))

export async function log(actor: string, action: string, entity: string, entityId: string, detail: string) {
  const now = new Date().toISOString()
  await db.audit.add({ id: 'aud-' + crypto.randomUUID().slice(0, 13), createdAt: now, updatedAt: now, isSample: false, actor, action, entity, entityId, detail })
}
/** Every change and its audit entry are saved together, or not at all. */
export const atomic = <R>(fn: () => Promise<R>): Promise<R> => db.transaction(fn)

/** Counters live in the database, so a number is never given out twice, even after a delete. */
async function nextNumber(table: TableName, [field, prefix, width]: [string, string, number]) {
  const key = 'counter:' + table + ':' + prefix; const stored = Number((await db.meta.get(key))?.value ?? 0); let max = stored
  for (const r of await tbl(table).toArray()) { const s = String(r[field] ?? ''); if (s.startsWith(prefix)) max = Math.max(max, parseInt(s.slice(prefix.length), 10) || 0) }
  await db.meta.put({ key, value: max + 1 }); return prefix + String(max + 1).padStart(width, '0')
}
export function createRecord(table: TableName, data: Row, actor: string): Promise<Row> {
  return atomic(async () => {
    const now = new Date().toISOString(); const row: Row = { ...data, id: PREFIX[table] + '-' + crypto.randomUUID().slice(0, 13), createdAt: now, updatedAt: now, isSample: false }
    const n = NUMBERING[table]; if (n && !row[n[0]]) row[n[0]] = await nextNumber(table, n)
    await tbl(table).add(row); await log(actor, 'CREATE', table, row.id, `Created ${row[n?.[0] ?? 'id']}`); return row
  })
}
/**
 * Saves only the fields that differ from what is stored, and records the old and new value of each.
 * `expected` is the updatedAt the user was looking at: if someone else has saved since, the change is refused.
 */
export function updateRecord(table: TableName, id: string, patch: Row, actor: string, opts: { expected?: string; note?: string } = {}): Promise<Row> {
  return atomic(async () => {
    const prev = await tbl(table).get(id); if (!prev) throw new RuleError('This record no longer exists. It may have been deleted.')
    if (opts.expected && prev.updatedAt !== opts.expected) throw new RuleError('Someone else changed this record while you were editing. Close the form and open it again to see the latest version.')
    const changed = Object.keys(patch).filter(k => !['id', 'createdAt', 'updatedAt'].includes(k) && !same(prev[k], patch[k])); if (!changed.length) return prev
    const stamp = new Date(Math.max(Date.now(), new Date(prev.updatedAt).getTime() + 1)).toISOString()
    const next = { ...prev, ...Object.fromEntries(changed.map(k => [k, patch[k]])), updatedAt: stamp }
    await tbl(table).put(next)
    const n = NUMBERING[table]; const ref = n && prev[n[0]] ? prev[n[0]] + ': ' : ''
    await log(actor, 'UPDATE', table, id, ref + changed.map(k => (HIDDEN.includes(k) ? `${k} changed (value hidden)` : `${k} ${show(prev[k])} → ${show(patch[k])}`)).join('; ') + (opts.note ? `. ${opts.note}` : ''))
    return next
  })
}
export async function blockers(table: TableName, id: string): Promise<string[]> {
  const out: string[] = []
  for (const [t, k] of REFS[table] ?? []) { const c = await tbl(t).filter((r: Row) => r[k] === id).count(); if (c) out.push(`${c} linked ${t}`) }
  return out
}
export function deleteRecord(table: TableName, id: string, actor: string): Promise<void> {
  return atomic(async () => {
    const row = await tbl(table).get(id); if (!row) throw new RuleError('This record has already been deleted.')
    if (table === 'trips' && !['Scheduled', 'Awaiting Approval', 'Cancelled'].includes(row.status)) throw new RuleError(`Cannot delete ${row.tripNo}: it is ${row.status.toLowerCase()}. Trips are kept once approved.`)
    const b = await blockers(table, id); if (b.length) throw new RuleError('Cannot delete: ' + b.join(', ') + '. Change its status instead.')
    await tbl(table).delete(id); await log(actor, 'DELETE', table, id, `Deleted ${row[NUMBERING[table]?.[0] ?? 'id']}`)
  })
}
export const saveSettings = (s: unknown, actor: string) => atomic(async () => {
  const prev = (await db.meta.get('settings'))?.value
  await db.meta.put({ key: 'settings', value: s }); await log(actor, 'SETTINGS', 'settings', 'settings', `From ${JSON.stringify(prev)} to ${JSON.stringify(s)}`)
})
