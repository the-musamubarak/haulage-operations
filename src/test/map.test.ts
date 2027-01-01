// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CITY_LIST } from '@/data/geo'
import { checkForm, formFields, formValues, readPlace, type FormCtx } from '@/domain/forms'
import { changesBetween } from '@/features/map/activity'
import { along, createRouter, metres, type Pt } from '@/lib/roads'
import { DEFAULT_SETTINGS } from '@/config/settings'
import { PRESETS } from '@/config/presets'
import { setupCodeForTests } from '../../server/auth'
import { db } from '../../server/db'
import { updateRecord } from '../../server/repo'
import { resetAndSeed } from '../../server/seed'
import { startServer } from './server'

const router = createRouter(JSON.parse(readFileSync('src/data/geo/roads.json', 'utf8'))); const city = (n: string): Pt => { const c = CITY_LIST.find(c => c.city === n)!; return [c.lng, c.lat] }
const km = (a: string, b: string) => router.route(city(a), city(b)).length / 1000
let s: Awaited<ReturnType<typeof startServer>>; let ctx: FormCtx
beforeAll(async () => { await resetAndSeed(PRESETS[0]); s = await startServer(); ctx = { vehicles: await db.vehicles.toArray(), depots: await db.depots.toArray(), trips: await db.trips.toArray(), drivers: await db.drivers.toArray(), clients: await db.clients.toArray(), users: await db.users.toArray(), settings: DEFAULT_SETTINGS, actor: 'T', userId: 'usr-1', now: Date.now() } })
afterAll(() => s.close())

describe('highway routes', () => {
  it('match known driving distances', () => { for (const [a, b, lo, hi] of [['Lagos', 'Ibadan', 120, 155], ['Port Harcourt', 'Warri', 180, 225], ['Kaduna', 'Kano', 215, 260], ['Lagos', 'Abuja', 680, 820]] as const) { expect(km(a, b), `${a} to ${b}`).toBeGreaterThan(lo); expect(km(a, b), `${a} to ${b}`).toBeLessThan(hi) } })
  it('reach every city by road, from start to end without a jump', () => { for (const c of CITY_LIST) if (c.city !== 'Kaduna') { const r = router.route(city('Kaduna'), [c.lng, c.lat]); expect(r.road, c.city).toBe(true); expect(r.line[0]).toEqual(city('Kaduna')); expect(r.line[r.line.length - 1]).toEqual([c.lng, c.lat]); expect(r.length / metres(city('Kaduna'), [c.lng, c.lat]), c.city).toBeLessThan(2) } })
  it('move a vehicle forward along the line', () => { const r = router.route(city('Lagos'), city('Kano')); expect(along(r, 0).point).toEqual(city('Lagos')); expect(along(r, 1).point).toEqual(city('Kano')); const a = along(r, 0.5), b = along(r, 0.5001); expect(metres(a.point, b.point)).toBeLessThan(r.length * 0.0002); expect(a.heading).toBeGreaterThanOrEqual(0); expect(a.heading).toBeLessThan(360) })
})
describe('exact spots', () => {
  it('reads a point the way Google Maps copies it, and refuses other places', () => { expect(readPlace(' 9.0765, 7.3986 ')).toEqual({ lat: 9.0765, lng: 7.3986 }); for (const v of ['51.5, -0.1', '9.07', 'Abuja', '7.3986 9.0765', '']) expect(readPlace(v)).toBeNull() })
  it('a pin is kept, moved, and removed', async () => {
    const t = (await db.theft.toArray())[0]; const values = (r: any, x = {}) => ({ ...formValues(formFields('theft', ctx, r), r), ...x }); const save = (r: any, x = {}) => { const o = checkForm('theft', values(r, x), r, ctx); if ('errors' in o) throw new Error(JSON.stringify(o.errors)); return { ...r, ...o.data } }
    expect(save(t)).toMatchObject({ lat: t.lat, lng: t.lng }); const pinned = save(t, { place: '7.8023, 6.7333' }); expect(pinned).toMatchObject({ lat: 7.8023, lng: 6.7333, pinned: true }); expect(save(pinned, { state: 'Kano' })).toMatchObject({ lat: 7.8023, pinned: true })
    const c = CITY_LIST.find(c => c.state === t.state)!; expect(save(pinned, { place: '' })).toMatchObject({ lat: c.lat, lng: c.lng, pinned: false })
  })
  it('a depot must have one', async () => { const p = ctx.depots[0]; const v = formValues(formFields('depots', ctx, p), p); expect(checkForm('depots', { ...v, place: '' }, p, ctx)).toHaveProperty('errors.place'); expect(checkForm('depots', v, p, ctx)).toMatchObject({ data: { lat: p.lat, lng: p.lng } }) })
})
describe('live changes', () => {
  const read = async (cookie: string) => { const r = await fetch(s.base + '/api/live', { headers: { Cookie: cookie } }); return r }
  it('tells a signed-in browser within a second, and nobody else', async () => {
    expect((await read('')).status).toBe(401); const b = s.browser(); await b.call('setup', { code: setupCodeForTests(), name: 'Halima Test', email: 'halima@example.com', password: 'orange kettle 48 river' })
    const r = await read(b.cookie); expect(r.headers.get('content-type')).toBe('text/event-stream'); const body = r.body!.getReader(); const next = async () => new TextDecoder().decode((await body.read()).value)
    const first = Number(/data: (\d+)/.exec(await next())![1]); const t = (await db.theft.toArray())[0]; const at = Date.now(); await updateRecord('theft', t.id, { location: 'Somewhere else' }, 'T'); const text = await next()
    expect(Number(/data: (\d+)/.exec(text)![1])).toBeGreaterThan(first); expect(Date.now() - at).toBeLessThan(1000); expect(text).not.toMatch(/Somewhere/)
    await b.call('sign-out', {}); await updateRecord('theft', t.id, { location: 'Again' }, 'T'); let end = false; for (let i = 0; i < 3 && !end; i++) end = (await body.read()).done; expect(end).toBe(true)
  })
  it('describes what changed', async () => {
    const lookup = { depot: () => 'Lagos', vehicle: () => 'TNK-0001', driver: () => '', client: () => '' }; const a = { trips: ctx.trips, theft: [], incidents: [], depots: ctx.depots } as any; const t = ctx.trips[0]
    const b = { ...a, trips: ctx.trips.map(x => x === t ? { ...t, status: 'Delayed', updatedAt: 'later' } : x), lookup, now: 1 }; expect(changesBetween(a, { ...a, lookup, now: 1 } as any)).toEqual([]); expect(changesBetween(a, b as any)).toMatchObject([{ id: t.id, tone: 'late', text: `${t.tripNo}: delayed` }])
  })
})
