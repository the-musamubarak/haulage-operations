// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { db, sql } from '../../server/db'
import { createLink, forgetTries, setupCodeForTests } from '../../server/auth'
import { MOST_CHANGES, resetIfDue, wrongDatabase } from '../../server/demo'
import { DEFAULT_SETTINGS } from '@/config/settings'
import { formFields, formValues } from '@/domain/forms'
import { startServer } from './server'

let s: Awaited<ReturnType<typeof startServer>>; const DAY = 86_400_000
const values = async (table: string, row: any) => { const c = { vehicles: await db.vehicles.toArray(), depots: await db.depots.toArray(), drivers: await db.drivers.toArray(), clients: await db.clients.toArray(), trips: await db.trips.toArray(), users: await db.users.toArray(), settings: DEFAULT_SETTINGS, actor: '', userId: '', now: Date.now() }; return formValues(formFields(table, c, row), row) }
const as = async (role: string, ip?: string) => { const b = s.browser(ip); const r = await b.call('try', { role }); expect(r.status).toBe(200); expect(r.body.user.role).toBe(role); return b }
const driver = async (name: string) => { const d = (await db.drivers.toArray())[0]; return { table: 'drivers', id: d.id, expected: d.updatedAt, values: { ...await values('drivers', d), name } } }
beforeAll(async () => { expect(wrongDatabase(true)).toBeUndefined(); expect(await resetIfDue()).toBe(true); s = await startServer({ demo: true }) })
afterAll(() => s.close()); beforeEach(() => forgetTries())

it('lets visitors in without a password, only as the roles on offer', async () => {
  expect((await s.browser().call('me')).body).toEqual({ user: null, setup: false, demo: 'shared' })
  for (const r of ['superadmin', 'ops', 'dispatch']) await as(r)
  for (const r of ['hr', 'finance', '', 'constructor']) expect((await s.browser().call('try', { role: r })).status).toBe(400)
  expect((await s.browser().call('data')).status).toBe(401); expect((await s.browser().call('try', { role: 'ops' }, { Origin: 'https://evil.example' })).status).toBe(403)
})
it('has no passwords, links or first administrator', async () => {
  const token = (await createLink('usr-1', 'test')).token; const pw = 'orange kettle 48 river'
  for (const b of [s.browser(), await as('superadmin')]) for (const [p, x] of [['setup', { code: setupCodeForTests(), name: 'A B', email: 'a@b.co', password: pw }], ['link', { token }], ['link/use', { token, password: pw }], ['sign-in', { email: 'a@b.co', password: pw }], ['password', { old: pw, password: pw }]] as const) expect((await b.call(p, x)).status, p).toBe(403)
  expect(sql.prepare('SELECT COUNT(*) n FROM credentials').get()!.n).toBe(0)
})
it('keeps accounts, settings and the reset button out of reach, and lets the rest work', async () => {
  const a = await as('superadmin'); const u = db.users.peek('usr-2')!
  for (const [c, x] of [['passwordLink', { id: 'usr-1' }], ['reset', { preset: 'standard' }], ['settings', { settings: {} }], ['save', { table: 'users', id: u.id, expected: u.updatedAt, values: await values('users', u) }], ['delete', { table: 'users', id: u.id }], ['anythingNew', {}]] as const) expect((await a.call('do/' + c, x)).status, c).toBe(403)
  expect(db.users.peek('usr-2')).toEqual(u)
  const r = await a.call('do/save', await driver('Visitor Test')); expect(r.status, JSON.stringify(r.body)).toBe(200)
  expect((await s.browser().call('do/save', await driver('Nobody'))).status).toBe(401); expect((await (await as('dispatch')).call('do/save', await driver('Not Allowed'))).status).toBe(403)
})
it('one visitor cannot flood it', async () => {
  const a = await as('superadmin', '9.9.9.9'); expect((await a.call('do/approveTrip', { id: 'x'.repeat(20_000) })).status).toBe(413)
  const r = await Promise.all(Array.from({ length: 205 }, () => a.call('do/approveTrip', { id: 'none' }))); expect(r.filter(x => x.status === 429)).toHaveLength(5)
  expect((await (await as('superadmin', '8.8.8.8')).call('do/save', await driver('Other Visitor'))).status).toBe(200)
  const at = new Date().toISOString(); await db.audit.bulkAdd(Array.from({ length: MOST_CHANGES }, (_, i) => ({ id: 'aud-full-' + i, createdAt: at, updatedAt: at, isSample: false, actor: 't', action: 'T', entity: 't', entityId: '-', detail: '' })))
  expect((await (await as('ops', '8.8.8.8')).call('do/approveTrip', { id: 'none' })).body.error).toMatch(/starts fresh at 3 am/)
})
it('starts fresh once a night, and visitors stay signed in', async () => {
  const a = await as('superadmin'); const before = (await a.call('data?epoch=&since=0')).body; expect(JSON.stringify(before.rows.drivers)).toContain('Other Visitor'); expect(await resetIfDue()).toBe(false)
  expect(await resetIfDue(Date.now() + DAY)).toBe(true); const after = (await a.call(`data?epoch=${before.epoch}&since=${before.rev}`)).body
  expect(after.all).toBe(true); expect(JSON.stringify(after.rows)).not.toMatch(/Other Visitor|aud-full/); expect(after.rows.audit).toHaveLength(1); expect(after.rows.trips.length).toBeGreaterThan(100)
})
it('the demo and the real app refuse each other\'s database', async () => {
  expect(wrongDatabase(true)).toBeUndefined(); expect(wrongDatabase(false)).toMatch(/belongs to the demo/); sql.exec('DROP TABLE demo_copy')
  expect(wrongDatabase(true)).toMatch(/not made by the demo/); expect(wrongDatabase(false)).toBeUndefined()
})
it('the real app has no way in without a password', async () => {
  const real = await startServer(); try { const b = real.browser(); const r = await b.call('try', { role: 'superadmin' }); expect(r.status).toBe(401); expect(r.set).toBeNull(); expect((await b.call('me')).body.user).toBeNull() } finally { await real.close() }
})
