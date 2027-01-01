/** Everything a signed-in person can change. Each command checks the role itself, and the whole command is one transaction. */
import { z } from 'zod'
import { db } from './db'
import { RuleError } from './errors'
import { createLink, endSessions } from './auth'
import { atomic, createRecord, deleteRecord, saveSettings, updateRecord } from './repo'
import { resetAndSeed } from './seed'
import * as trips from './workflow'
import { PRESETS } from '@/config/presets'
import { DEFAULT_SETTINGS, settingsErrors, type AppSettings } from '@/config/settings'
import { DRIVER_LICENCE_DOC, latestDoc } from '@/domain/eligibility'
import { FORMS, checkForm, type FormCtx } from '@/domain/forms'
import { mayWrite } from '@/domain/roles'
import type { TableName } from '@/domain/tables'
import type { AppUser } from '@/domain/types'

const id = z.string().min(1).max(60), text = z.string().max(4000), qty = z.number()
const product = z.enum(['PMS', 'AGO', 'ATK', 'LPG', 'CNG'])
const settingsShape = z.strictObject({
  shortageTolerancePct: z.strictObject({ PMS: z.number(), AGO: z.number(), ATK: z.number(), LPG: z.number(), CNG: z.number() }), riskBands: z.strictObject({ lowMax: z.number(), mediumMax: z.number(), highMax: z.number() }),
  licenceWarnDays: z.number(), minDeliveriesForWatchlist: z.number(), prices: z.array(z.strictObject({ product, from: z.string(), price: z.number() })).max(2000),
})
/** The account as it is now, not as it was when the request arrived. */
const fresh = (u: AppUser) => { const n = db.users.peek(u.id); if (n?.status !== 'Active') throw new RuleError('Sign in again to do this.', 401); return n }
const allow = (u: AppUser, ...mods: string[]) => { if (!mods.some(m => mayWrite(u.role, m))) throw new RuleError('Your role cannot do this.', 403) }
const form = (t: string) => { const f = Object.hasOwn(FORMS, t) ? FORMS[t] : undefined; if (!f) throw new RuleError('This cannot be changed here.'); return f }

async function ctx(u: AppUser): Promise<FormCtx> {
  return { vehicles: await db.vehicles.toArray(), depots: await db.depots.toArray(), trips: await db.trips.toArray(), drivers: await db.drivers.toArray(), clients: await db.clients.toArray(), users: await db.users.toArray(),
    settings: { ...DEFAULT_SETTINGS, ...(await db.meta.get('settings'))?.value as Partial<AppSettings> }, actor: u.name, userId: u.id, now: Date.now() }
}
/** A driver's licence date is kept on the driver and on the document. Saving either one updates the other. */
async function follow(table: string, r: any, prev: any, actor: string) {
  if (table === 'compliance' && r.type === DRIVER_LICENCE_DOC) { const cur = latestDoc(await db.compliance.toArray(), r.entityId, r.type); if (cur) await updateRecord('drivers', r.entityId, { licenceExpiry: cur.expiresAt }, actor, { note: `From ${cur.docNo}` }) }
  if (table === 'drivers' && prev?.licenceExpiry !== r.licenceExpiry) {
    const doc = latestDoc(await db.compliance.toArray(), r.id, DRIVER_LICENCE_DOC)
    if (doc) await updateRecord('compliance', doc.id, { expiresAt: r.licenceExpiry }, actor, { note: `From ${r.driverNo}` })
    else await createRecord('compliance', { type: DRIVER_LICENCE_DOC, entityType: 'Driver', entityId: r.id, entityLabel: r.name, issuedAt: new Date().toISOString(), expiresAt: r.licenceExpiry, owner: 'HR' }, actor)
  }
}
const command = <S extends z.ZodTypeAny>(shape: S, run: (x: z.infer<S>, u: AppUser) => Promise<unknown>) => ({ shape, run })
const COMMANDS = {
  save: command(z.object({ table: z.string(), id: id.optional(), expected: z.string().optional(), values: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) }), async (x, who) => {
    const row = await atomic(async () => {
      const u = fresh(who); allow(u, ...form(x.table).mods); const t = x.table as TableName; const prev = x.id ? await (db as any)[t].get(x.id) : undefined
      if (x.id && !prev) throw new RuleError('This record no longer exists. It may have been deleted.'); if (x.id && !x.expected) throw new RuleError('Open the record again and retry.')
      if (x.id && prev.updatedAt !== x.expected) throw new RuleError('Someone else changed this record while you were editing. Close the form and open it again to see the latest version.', 409)
      if (t === 'trips' && prev && !['Scheduled', 'Awaiting Approval'].includes(prev.status)) throw new RuleError(`${prev.tripNo} can no longer be edited: it is ${prev.status.toLowerCase()}.`)
      const r = checkForm(t, x.values, prev, await ctx(u)); if ('errors' in r) throw new RuleError('Check the details.', 400, r.errors)
      const saved = prev ? await updateRecord(t, prev.id, r.data, u.name) : await createRecord(t, r.data, u.name); await follow(t, saved, prev, u.name)
      return { saved, out: t === 'users' && prev && (saved.role !== prev.role || saved.status !== prev.status) }
    })
    if (row.out) endSessions(row.saved.id); return row.saved
  }),
  delete: command(z.object({ table: z.string(), id }), (x, who) => atomic(async () => { const u = fresh(who), f = form(x.table); allow(u, ...f.mods); if (!f.canDelete) throw new RuleError('These records cannot be deleted.'); await deleteRecord(x.table as TableName, x.id, u.name) })),
  approveTrip: command(z.object({ id }), (x, u) => trips.approveTrip(x.id, u.id)),
  cancelTrip: command(z.object({ id, reason: text }), (x, u) => trips.cancelTrip(x.id, x.reason, u.id)),
  dispatchTrip: command(z.object({ id, loadedQty: qty }), (x, u) => trips.dispatchTrip(x.id, x.loadedQty, u.id)),
  moveTrip: command(z.object({ id, to: z.enum(['In Transit', 'Delayed']), reason: text.optional() }), (x, u) => trips.moveTrip(x.id, x.to, u.id, x.reason)),
  closeInvestigation: command(z.object({ id, outcome: text }), (x, u) => trips.closeInvestigation(x.id, x.outcome, u.id)),
  recordDelivery: command(z.object({ id, loadedQty: qty.nullish(), deliveredQty: qty, deliveredAt: z.string().max(40), delayReason: text.optional() }), ({ id, loadedQty, ...x }, u) => trips.recordDelivery(id, { ...x, loadedQty: loadedQty ?? undefined }, u.id)),
  reconcile: command(z.object({ id, cause: z.enum(['', 'Metering / temperature', 'Decanting / ullage', 'Loading short-fill', 'Documentation error', 'Suspected pilferage', 'Unexplained']), note: text, approve: z.boolean() }), ({ id, ...x }, u) => trips.reconcile(id, x, u.id)),
  settings: command(z.object({ settings: settingsShape }), (x, who) => atomic(async () => { const u = fresh(who); allow(u, 'settings'); const e = settingsErrors(x.settings); if (e.length) throw new RuleError(e.join('. ')); await saveSettings(x.settings, u.name) })),
  reset: command(z.object({ preset: z.string() }), (x, who) => atomic(async () => { const u = fresh(who); allow(u, 'settings'); const p = PRESETS.find(p => p.key === x.preset); if (!p) throw new RuleError('Choose a dataset size.'); await resetAndSeed(p, u.name) })),
  passwordLink: command(z.object({ id }), async (x, who) => { const u = fresh(who); allow(u, 'users'); return createLink(x.id, u.name) }),
}
export type CommandName = keyof typeof COMMANDS
export async function runCommand(name: string, body: unknown, u: AppUser) {
  const c = Object.hasOwn(COMMANDS, name) ? COMMANDS[name as CommandName] : undefined; if (!c) throw new RuleError('Not found.', 404)
  const x = c.shape.safeParse(body); if (!x.success) throw new RuleError('Something in the form is missing or is not valid.')
  return (c.run as (x: unknown, u: AppUser) => Promise<unknown>)(x.data, u)
}
