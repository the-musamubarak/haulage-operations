/** What each person's browser receives: everything once, then only what changed. Private values are removed here, before they leave the server. */
import { changes, db } from './db'
import { ROLES, mayView } from '@/domain/roles'
import { TABLES, type TableName } from '@/domain/tables'
import type { AppUser } from '@/domain/types'

const HIDDEN = '••••••••'
function visible(t: TableName | 'meta', r: any, me: AppUser): any {
  if (t === 'audit') return mayView(me.role, 'audit') ? r : null
  if (t === 'users') return r.id === me.id || mayView(me.role, 'users') ? r : { id: r.id, name: r.name, role: r.role, department: r.department, status: r.status, email: '', createdAt: r.createdAt, updatedAt: r.updatedAt, isSample: r.isSample }
  if (t === 'drivers') { const open = ROLES[me.role].sensitive; const named = ['drivers', 'trips', 'dispatch'].some(m => mayView(me.role, m)); return { ...r, ...(open ? {} : { phone: HIDDEN, licenceNo: HIDDEN }), ...(named ? {} : { name: r.driverNo }) } }
  return r
}
export async function feed(me: AppUser, epoch: string | null, since: number) {
  const all = epoch !== changes.epoch || !(since > 0); const rows: Partial<Record<string, any[]>> = {}; const gone: Record<string, string[]> = {}
  const from = all ? [...TABLES, 'meta' as const] : null
  if (from) for (const t of from) rows[t] = (await (db as any)[t].toArray()).filter((r: any) => t !== 'meta' || r.key === 'settings').map((r: any) => visible(t, r, me)).filter(Boolean)
  else for (const [k, rev] of changes.at) if (rev > since) {
    const i = k.indexOf('/'), t = k.slice(0, i) as TableName | 'meta', id = k.slice(i + 1); if (t === 'meta' && id !== 'settings') continue
    const r = (db as any)[t].peek(id); if (!r) (gone[t] ??= []).push(id); else { const v = visible(t, r, me); if (v) (rows[t] ??= []).push(v) }
  }
  return { epoch: changes.epoch, rev: changes.rev, all, rows, gone }
}
