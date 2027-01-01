// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, sql } from '../../server/db'
import { seedIfEmpty } from '../../server/seed'
import { forgetTries, IDLE, LINK_LIFE, setupCodeForTests } from '../../server/auth'
import { PRESETS } from '@/config/presets'
import { passwordProblem } from '@/domain/password'
import { formFields, formValues } from '@/domain/forms'
import { startServer } from './server'

type B = Awaited<ReturnType<typeof startServer>>['browser'] extends (ip?: string) => infer R ? R : never
let s: Awaited<ReturnType<typeof startServer>>; let admin: B
const PW = 'orange kettle 48 river', PW2 = 'seven quiet lanterns 9'; const BOSS = { name: 'Halima Test', email: 'halima@example.com', password: PW }
/** Gives a sample person a password and signs them in. */
async function person(id: string, password = PW2) { const l = (await admin.call('do/passwordLink', { id })).body.result.token; const b = s.browser(); expect((await b.call('link/use', { token: l, password })).status).toBe(200); return b }
beforeAll(async () => { await seedIfEmpty(PRESETS[0]); s = await startServer(); admin = s.browser() })
afterAll(() => s.close()); beforeEach(() => { forgetTries(); vi.useRealTimers() })

describe('first administrator', () => {
  it('needs the code from the server log, a good password, and works once', async () => {
    expect((await admin.call('me')).body).toEqual({ user: null, setup: true, demo: false })
    expect((await admin.call('setup', { ...BOSS, code: '0000-0000-0000' })).body.fields.code).toBeTruthy()
    expect((await admin.call('setup', { ...BOSS, code: setupCodeForTests(), password: 'halima-halima-1' })).body.fields.password).toMatch(/name/)
    // The same person twice: either request may win, and the tests below sign in as them.
    const both = await Promise.all([admin.call('setup', { ...BOSS, code: setupCodeForTests() }), s.browser().call('setup', { ...BOSS, code: setupCodeForTests() })])
    expect(both.map(r => r.status).sort()).toEqual([200, 409]); admin = s.browser()
    expect((await admin.call('sign-in', { email: BOSS.email, password: PW })).body.user.role).toBe('superadmin'); expect((await admin.call('me')).body.setup).toBe(false)
  })
})

describe('signing in', () => {
  it('uses a cookie that scripts cannot read, and never stores the password or token itself', async () => {
    const r = await s.browser().call('sign-in', { email: ' HALIMA@example.com ', password: PW }); expect(r.set).toMatch(/HttpOnly; SameSite=Strict/); expect(JSON.stringify(r.body)).not.toMatch(/hash|password/i)
    const secure = await startServer({ secure: true }); expect((await secure.browser().call('sign-in', { email: BOSS.email, password: PW })).set).toMatch(/^__Host-session=.*Path=\/;.*Secure/); await secure.close()
    const kept = JSON.stringify([sql.prepare('SELECT * FROM credentials').all(), sql.prepare('SELECT * FROM sessions').all(), sql.prepare('SELECT json FROM records').all()]); expect(kept).not.toContain(PW); expect(kept).not.toContain(r.set!.split(/[=;]/)[1])
  })
  it('gives the same answer for a wrong password, an unknown email and a person without a password', async () => {
    const a = await Promise.all([[BOSS.email, 'wrong wrong wrong'], ['nobody@example.com', PW], ['amina.yusuf@demo.invalid', PW]].map(([email, password]) => s.browser().call('sign-in', { email, password })))
    for (const r of a) { expect(r.status).toBe(401); expect(r.body).toEqual(a[0].body); expect(r.set).toBeNull() }
  })
  it('stops guessing after five tries, even when they arrive together, without locking out the real person', async () => {
    const thief = s.browser('66.6.6.6'); const r = await Promise.all(Array.from({ length: 12 }, () => thief.call('sign-in', { email: BOSS.email, password: 'guess guess guess' })))
    expect(r.filter(x => x.status === 401)).toHaveLength(5); expect(r.filter(x => x.status === 429)).toHaveLength(7); expect((await thief.call('sign-in', { email: BOSS.email, password: PW })).status).toBe(429)
    expect((await s.browser('7.7.7.7').call('sign-in', { email: BOSS.email, password: PW })).status).toBe(200)
  })
  it('signing out ends the session on the server, not only in the browser', async () => {
    const b = s.browser(); await b.call('sign-in', { email: BOSS.email, password: PW }); const old = b.cookie; await b.call('sign-out', {}); b.cookie = old; expect((await b.call('data')).status).toBe(401)
  })
  it('ends after eight hours without use. Background updates do not count as use', async () => {
    const b = s.browser(); await b.call('sign-in', { email: BOSS.email, password: PW }); const t = Date.now(); vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(t + IDLE - 60_000); expect((await b.call('data')).status).toBe(200); vi.setSystemTime(t + IDLE + 60_000); expect((await b.call('data')).status).toBe(401)
  })
  it('checks password quality', () => {
    for (const p of ['short', 'password12345', 'aaaaaaaaaaaaaaaa', '123456789012', 'Nigeria@1234567', 'halima loves tea']) expect(passwordProblem(p, BOSS), p).not.toBe(''); expect(passwordProblem(PW, BOSS)).toBe('')
  })
})

describe('password links', () => {
  it('work once, only the newest one, and not after they expire or the account is disabled', async () => {
    const make = async () => (await admin.call('do/passwordLink', { id: 'usr-9' })).body.result.token as string; const a = await make(), b = await make(); const x = s.browser()
    expect((await x.call('link', { token: a })).status).toBe(410); expect((await x.call('link', { token: b })).body.name).toBe('Chidi Okeke')
    const r = await Promise.all([x.call('link/use', { token: b, password: PW2 }), s.browser().call('link/use', { token: b, password: PW })]); expect(r.map(r => r.status).sort()).toEqual([200, 410])
    const c = await make(); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() + LINK_LIFE + 1000); expect((await s.browser().call('link', { token: c })).status).toBe(410)
  })
  it('a reset signs out the person\'s other devices, and so does changing your password', async () => {
    const a = await person('usr-8'); await person('usr-8', PW); expect((await a.call('data')).status).toBe(401)
    const one = s.browser(), two = s.browser(); for (const b of [one, two]) await b.call('sign-in', { email: 'sani.garba@demo.invalid', password: PW })
    expect((await one.call('password', { old: 'not this one', password: PW2 })).body.fields.old).toBeTruthy(); expect((await one.call('password', { old: PW, password: PW2 })).status).toBe(200)
    expect((await one.call('data')).status).toBe(200); expect((await two.call('data')).status).toBe(401); expect((await s.browser().call('sign-in', { email: 'sani.garba@demo.invalid', password: PW })).status).toBe(401)
  })
})

describe('the server decides, whatever the browser sends', () => {
  const edit = async (b: B, table: string, row: any, x: Record<string, unknown> = {}) => { const c = { vehicles: await db.vehicles.toArray(), depots: await db.depots.toArray(), drivers: await db.drivers.toArray(), clients: await db.clients.toArray(), trips: await db.trips.toArray(), users: await db.users.toArray() } as any; return b.call('do/save', { table, id: row.id, expected: row.updatedAt, values: { ...formValues(formFields(table, c, row), row), ...x } }) }
  it('gives nothing to someone who has not signed in', async () => {
    const b = s.browser(); expect((await b.call('data')).status).toBe(401); for (const c of ['save', 'delete', 'approveTrip', 'settings', 'reset', 'passwordLink']) expect((await b.call('do/' + c, {})).status).toBe(401)
  })
  it('refuses requests from other sites and anything that is not JSON', async () => {
    expect((await admin.call('sign-out', {}, { Origin: 'https://evil.example' })).status).toBe(403); expect((await admin.call('sign-out', {}, { 'Sec-Fetch-Site': 'same-site' })).status).toBe(403); expect((await admin.call('sign-out', '{}', { 'Content-Type': 'text/plain' })).status).toBe(415); expect((await admin.call('me')).body.user).not.toBeNull()
  })
  it('a role can only change its own modules, and cannot make itself administrator', async () => {
    const b = await person('usr-11'); const me = (await db.users.get('usr-11'))!; const v = (await db.vehicles.toArray())[0]
    for (const r of [await edit(b, 'vehicles', v, { make: 'X' }), await edit(b, 'users', me, { role: 'superadmin' }), await b.call('do/passwordLink', { id: 'usr-1' }), await b.call('do/reset', { preset: 'lite' }), await b.call('do/delete', { table: 'risks', id: 'x' })]) expect(r.status).toBe(403)
    for (const t of ['audit', 'deliveries', 'meta', '__proto__', 'constructor']) expect((await admin.call('do/save', { table: t, values: {} })).status).toBe(400); expect((await admin.call('do/constructor', {})).status).toBe(404)
  })
  it('hides private values by role before they are sent', async () => {
    const hr = (await (await person('usr-12')).call('data')).body.rows, fin = (await (await person('usr-11')).call('data')).body.rows; const real = (await db.drivers.toArray())[0]
    expect(hr.drivers[0].phone).toBe(real.phone); expect(JSON.stringify(fin)).not.toContain(real.phone); expect(JSON.stringify(fin.drivers)).not.toContain(real.licenceNo); expect(fin.drivers[0].name).toBe(real.driverNo)
    expect(fin.audit).toEqual([]); expect(fin.users.filter((u: any) => u.email)).toHaveLength(1); expect(fin.meta.map((m: any) => m.key)).toEqual(['settings'])
  })
  it('ignores fields that are not on the form and choices that are not offered', async () => {
    const v = (await db.vehicles.toArray()).find(v => v.status === 'Available')!; expect((await edit(admin, 'vehicles', v, { mileageKm: v.mileageKm + 1, fleetId: 'HACK', isSample: 0 })).status).toBe(200); const after = (await db.vehicles.get(v.id))!; expect([after.fleetId, after.isSample, after.mileageKm]).toEqual([v.fleetId, true, v.mileageKm + 1])
    expect((await edit(admin, 'vehicles', after, { depotId: 'nowhere' })).body.fields.depotId).toBeTruthy(); expect((await edit(admin, 'vehicles', after, { status: 'On Trip' })).status).toBe(400); expect((await edit(admin, 'vehicles', v, { make: 'Late' })).status).toBe(409)
  })
  it('two people are needed for a trip, taken from who is signed in', async () => {
    const amina = await person('usr-5'), tunde = await person('usr-6'); const d = { v: (await db.vehicles.toArray()).find(v => v.status === 'Available' && v.driverId && v.products.includes('PMS'))!, c: (await db.clients.toArray())[0] }
    const t = (await amina.call('do/save', { table: 'trips', values: { vehicleId: d.v.id, clientId: d.c.id, destCity: 'Ibadan', product: 'PMS', plannedQty: 20000, dispatchAt: new Date().toISOString().slice(0, 10), preparedBy: 'usr-6', status: 'Loading' } })).body.result
    expect(t).toMatchObject({ status: 'Awaiting Approval', preparedBy: ['usr-5'], requestedBy: 'Amina Yusuf' }); expect((await amina.call('do/approveTrip', { id: t.id, userId: 'usr-6' })).body.error).toMatch(/someone else must approve/)
    const r = await tunde.call('do/approveTrip', { id: t.id }); expect(r.body.error ?? '').not.toMatch(/someone else/); if (r.status === 200) expect((await db.trips.get(t.id))!.approvedBy).toBe('Tunde Bakare')
  })
  it('a disabled person is out at once and cannot come back', async () => {
    const b = await person('usr-13'); expect((await edit(admin, 'users', (await db.users.get('usr-13'))!, { status: 'Disabled' })).status).toBe(200); expect((await b.call('data')).status).toBe(401); expect((await s.browser().call('sign-in', { email: 'peter.ojo@demo.invalid', password: PW2 })).status).toBe(401)
    const me = (await db.users.toArray()).find(u => u.email === BOSS.email)!; expect((await edit(admin, 'users', me, { status: 'Disabled' })).body.fields.status).toBeTruthy()
  })
  it('sends only what changed, including deletions, and everything again after a restart', async () => {
    const a = (await admin.call('data')).body; const none = (await admin.call(`data?epoch=${a.epoch}&since=${a.rev}`)).body; expect([none.all, none.rows]).toEqual([false, {}])
    const r = (await db.risks.toArray())[0]; await edit(admin, 'risks', r, { title: 'Renamed' }); const x = (await db.actions.toArray())[0]; await admin.call('do/delete', { table: 'actions', id: x.id })
    const b = (await admin.call(`data?epoch=${a.epoch}&since=${a.rev}`)).body; expect(b.rows.risks.map((r: any) => r.title)).toEqual(['Renamed']); expect(b.gone).toEqual({ actions: [x.id] }); expect((await admin.call(`data?epoch=old&since=${a.rev}`)).body.all).toBe(true)
  })
  it('a failed command leaves nothing behind, in memory or in the file', async () => {
    const before = await db.audit.count(); await expect(db.transaction(async () => { await db.risks.update((await db.risks.toArray())[0].id, { title: 'Half' }); await db.audit.clear(); throw new Error('stop') })).rejects.toThrow('stop')
    expect(await db.audit.count()).toBe(before); expect((await db.risks.toArray()).some(r => r.title === 'Half')).toBe(false); expect(sql.prepare("SELECT count(*) n FROM records WHERE tbl = 'audit'").get()!.n).toBe(before)
  })
  it('resetting the sample data keeps accounts, passwords and real audit entries', async () => {
    expect((await admin.call('do/reset', { preset: 'lite' })).status).toBe(200); expect((await s.browser().call('sign-in', { email: BOSS.email, password: PW })).status).toBe(200); expect((await db.audit.toArray()).some(a => a.action === 'SIGN-IN FAILED')).toBe(true)
  })
  it('serves only files from the built app', async () => {
    for (const p of ['/..%2f..%2fpackage.json', '/%2e%2e/package.json', '/../package.json', '/%00', '/%zz']) { const r = await fetch(s.base + p); expect(await r.text()).not.toContain('"scripts"') }
    const r = await fetch(s.base + '/favicon.svg'); expect(r.status).toBe(200); expect(r.headers.get('content-security-policy')).toContain("script-src 'self'")
  })
})
