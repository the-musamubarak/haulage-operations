/** The demo: the same app with its own records and no passwords. It only ever runs on a database that it created itself. */
import { randomUUID } from 'node:crypto'
import { limit, startSession } from './auth'
import { changes, db, sql } from './db'
import { RuleError } from './errors'
import { resetAndSeed } from './seed'
import { PRESETS } from '@/config/presets'
import { DEMO_ROLES } from '@/domain/demo'

const MIN = 60_000, DAY = 24 * 60 * MIN
/** What visitors may do. Anything not listed is off, so a new command stays off until someone adds it here. */
const ALLOWED = new Set(['save', 'delete', 'approveTrip', 'cancelTrip', 'dispatchTrip', 'moveTrip', 'closeInvestigation', 'recordDelivery', 'reconcile'])
export const DEMO_BODY = 10_000, MOST_CHANGES = 3000

/** Why this database must not be used, or nothing. It keeps demo visitors away from real records, and real records away from demo sessions. */
export function wrongDatabase(demo: boolean): string | undefined {
  const mark = !!sql.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'demo_copy'").get()
  if (!demo) return mark ? 'This database belongs to the demo, where anyone can sign in. Set DATA_FILE to another file.' : undefined
  if (mark) return
  if (sql.prepare('SELECT 1 FROM records UNION ALL SELECT 1 FROM credentials LIMIT 1').get()) return 'This database was not made by the demo, so the demo will not open it. Set DATA_FILE to a new file.'
  sql.exec('CREATE TABLE demo_copy (made_at TEXT); INSERT INTO demo_copy VALUES (CURRENT_TIMESTAMP)')
}
/** The last 3 am in Lagos (2 am UTC). */
const lastNight = (now: number) => Math.floor((now - 120 * MIN) / DAY) * DAY + 120 * MIN
/** Starts over once a night, and at start-up if the server was off at the time. Visitors stay signed in and see the fresh data. */
export async function resetIfDue(now = Date.now()) {
  const last = (await db.meta.get('seed'))?.value as { at: string } | undefined; if (last && new Date(last.at).getTime() >= lastNight(now)) return false
  await resetAndSeed(PRESETS[1], undefined, true); changes.epoch = randomUUID(); changes.at.clear(); return true
}
export async function tryAs(role: string, ip: string) {
  const r = DEMO_ROLES.find(r => r.role === role); if (!r) throw new RuleError('Choose one of the roles shown.'); limit([[`try:${ip}`, 60, 15 * MIN]])
  const u = (await db.users.toArray()).find(u => u.role === r.role && u.status === 'Active')!; return startSession(u.id)
}
export async function checkDemo(command: string, table: unknown, ip: string) {
  if (!ALLOWED.has(command) || table === 'users') throw new RuleError('This is switched off in the demo.', 403)
  limit([[`demo:${ip}`, 200, 15 * MIN]])
  if (await db.audit.count() >= MOST_CHANGES) throw new RuleError('The demo has taken all the changes it can today. It starts fresh at 3 am, Lagos time.', 429)
}
