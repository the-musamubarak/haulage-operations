// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../server/db'
import { createRecord, deleteRecord, updateRecord } from '../../server/repo'
import { resetAndSeed, seedIfEmpty } from '../../server/seed'
import { PRESETS } from '@/config/presets'
import { DEFAULT_SETTINGS, settingsErrors } from '@/config/settings'
import * as rules from '@/domain/recordRules'
import { dispatchBlockers, isActiveTrip } from '@/domain/eligibility'
import { withTolerance } from '@/domain/variance'
import { approveTrip, cancelTrip, closeInvestigation, dispatchTrip, moveTrip, reconcile, recordDelivery } from '../../server/workflow'
import { DAY, iso } from '@/lib/util'
import type { Trip, Vehicle } from '@/domain/types'

let now = 0; const A = 'Tester'; /** Requests, approves, drives the trip, and reconciles. */ const ASK = 'usr-5', OK = 'usr-6', FIN = 'usr-11'
const ctx = async (): Promise<rules.RuleCtx> => ({ vehicles: await db.vehicles.toArray(), depots: await db.depots.toArray(), trips: await db.trips.toArray(), settings: DEFAULT_SETTINGS, actor: A, userId: ASK, now })
/** A petrol tanker with a good driver, good documents and nothing else going on. */
async function truck(over: Partial<Vehicle> = {}, docs = true) {
  const dep = (await db.depots.toArray())[0]
  const d = await createRecord('drivers', { name: 'Test Driver', phone: '080', licenceNo: 'X1', licenceExpiry: iso(now + 200 * DAY), employment: 'Active', depotId: dep.id }, A)
  const v = await createRecord('vehicles', { plate: 'T-' + Math.random(), make: 'FAW', model: 'X', category: 'Tanker 6x4', capacity: 45000, unit: 'L', products: ['PMS', 'AGO'], depotId: dep.id, status: 'Available', driverId: d.id, ...over }, A)
  if (docs) for (const type of ['Vehicle registration', 'Insurance', 'Roadworthiness certificate']) await createRecord('compliance', { type, entityType: 'Vehicle', entityId: v.id, entityLabel: 'x', issuedAt: iso(now - DAY), expiresAt: iso(now + 100 * DAY), owner: 'Fleet' }, A)
  return v as Vehicle
}
async function trip(v: Vehicle, over = {}) {
  const c = (await db.clients.toArray())[0]; const x = { vehicleId: v.id, clientId: c.id, destCity: 'Ibadan', product: 'PMS', plannedQty: 40000, dispatchAt: iso(now + DAY / 4), ...over }
  return await createRecord('trips', rules.tripRecord(x, undefined, await ctx()), A) as Trip
}
const V = async (id: string) => (await db.vehicles.get(id))!; const Tr = async (id: string) => (await db.trips.get(id))!

beforeAll(async () => { now = Date.now(); await resetAndSeed(PRESETS[0]) })
beforeEach(() => { now = Date.now() })

describe('editing does not rewrite history', () => {
  it('saving a theft report unchanged changes nothing', async () => {
    const t = (await db.theft.toArray()).find(t => !t.sealIntact && t.tripId)!
    const keys = ['type', 'vehicleId', 'product', 'state', 'location', 'estQty', 'occurredAt', 'sealIntact', 'policeReported', 'status'] as const
    const form = Object.fromEntries(keys.map(k => [k, t[k]])); const before = await db.audit.count()
    await updateRecord('theft', t.id, rules.theftRecord(form, t, await ctx()), A)
    expect(await db.theft.get(t.id)).toEqual(t); expect(await db.audit.count()).toBe(before)
    await updateRecord('theft', t.id, rules.theftRecord({ ...form, location: 'New place' }, t, await ctx()), A)
    const after = (await db.theft.get(t.id))!; expect({ ...after, location: t.location, updatedAt: t.updatedAt }).toEqual(t)
  })
  it('keeps the driver, products and completion dates on unrelated edits', async () => {
    const c = await ctx(); const swap = { ...c, vehicles: c.vehicles.map(v => ({ ...v, driverId: 'someone-else' })) }
    const f = (await db.faults.toArray()).find(f => f.status === 'Fixed')!; expect(rules.faultRecord({ ...f, repairCost: 5 }, f, swap)).toEqual({ ...f, repairCost: 5 })
    const i = (await db.incidents.toArray())[0]; expect(rules.incidentRecord({ ...i, title: 'x' }, i, swap).driverId).toBe(i.driverId)
    const m = (await db.maintenance.toArray()).find(m => m.doneAt)!; expect(rules.maintenanceRecord({ ...m, cost: 1 }, m, c).doneAt).toBe(m.doneAt)
    const v = (await db.vehicles.toArray()).find(v => v.products.includes('ATK'))!; expect(rules.vehicleRecord({ ...v, mileageKm: 9 }, v).products).toContain('ATK')
  })
  it('links a new theft report to the trip the vehicle was on, and its driver', async () => {
    const t = (await db.trips.toArray()).filter(t => t.status === 'Delivered').find((t, _, all) => all.filter(o => o.vehicleId === t.vehicleId && Math.abs(+new Date(o.dispatchAt) - +new Date(t.dispatchAt)) < 5 * DAY).length === 1)!
    const r = rules.theftRecord({ vehicleId: t.vehicleId, occurredAt: t.dispatchAt, state: 'Oyo', product: 'PMS', estQty: 10 }, undefined, { ...(await ctx()), vehicles: [] })
    expect([r.tripId, r.driverId]).toEqual([t.id, t.driverId])
  })
  it('logs old and new values but never personal data', async () => {
    const d = (await db.drivers.toArray())[0]; await updateRecord('drivers', d.id, { phone: '0999', employment: 'On leave' }, A)
    const a = (await db.audit.toArray()).filter(a => a.entityId === d.id).pop()!; expect(a.detail).toContain(`employment ${d.employment} → On leave`); expect(a.detail).not.toContain('0999'); expect(a.detail).not.toContain(d.phone)
  })
  it('refuses a save over someone else\'s change, and on a deleted record', async () => {
    const v = await truck(); await updateRecord('vehicles', v.id, { make: 'DAF' }, 'B', { expected: v.updatedAt })
    await expect(updateRecord('vehicles', v.id, { make: 'Howo' }, A, { expected: v.updatedAt })).rejects.toThrow(/Someone else/)
    await expect(updateRecord('vehicles', 'gone', { make: 'x' }, A)).rejects.toThrow(/no longer exists/)
  })
})

describe('dispatch', () => {
  it('blocks missing papers, wrong product, overload and a missing driver', async () => {
    const t1 = await trip(await truck({}, false)); await expect(approveTrip(t1.id, OK)).rejects.toThrow(/Insurance is not on record/)
    const t2 = await trip(await truck(), { product: 'CNG', plannedQty: 999999 }); await expect(approveTrip(t2.id, OK)).rejects.toThrow(/cannot carry CNG.*more than the capacity/)
    const v = await truck({ driverId: null }); expect(rules.tripErrors({ vehicleId: v.id, product: 'PMS', plannedQty: 1, dispatchAt: iso(now) }, undefined, await ctx()).vehicleId).toMatch(/no driver/)
    expect((await Tr(t2.id)).status).toBe('Awaiting Approval')
  })
  it('a renewed document replaces the expired one', async () => {
    const v = await truck(); const docs = await db.compliance.toArray(); const old = { ...docs.find(d => d.entityId === v.id)!, id: 'old', expiresAt: iso(now - DAY) }
    expect(dispatchBlockers({ vehicle: v, driver: await db.drivers.get(v.driverId!), docs: [...docs, old], faults: [], trips: [], maintenance: [], now })).toEqual([])
  })
  it('approval takes the vehicle, and it cannot be booked twice', async () => {
    const v = await truck(); const a = await trip(v), b = await trip(v)
    const r = await Promise.allSettled([approveTrip(a.id, OK), approveTrip(b.id, OK)])
    expect(r.filter(x => x.status === 'fulfilled')).toHaveLength(1); expect((await V(v.id)).status).toBe('On Trip')
    expect((await db.trips.where('vehicleId').equals(v.id).toArray()).filter(isActiveTrip)).toHaveLength(1)
  })
  it('a driver on one trip cannot take another vehicle', async () => {
    const v = await truck(); const w = await truck({ driverId: v.driverId }); await approveTrip((await trip(v)).id, OK)
    await expect(approveTrip((await trip(w)).id, OK)).rejects.toThrow(/Driver is already on/)
  })
  it('cancelling needs a reason and frees the vehicle', async () => {
    const v = await truck(); const t = await trip(v); await approveTrip(t.id, OK)
    await expect(cancelTrip(t.id, '', OK)).rejects.toThrow(/reason/); await cancelTrip(t.id, 'Customer withdrew', OK); expect((await V(v.id)).status).toBe('Available')
  })
})

describe('a trip from approval to delivery', () => {
  it('runs end to end and produces a delivery with its variance', async () => {
    const v = await truck(); const t = await trip(v)
    await expect(moveTrip(t.id, 'In Transit', OK)).rejects.toThrow(/cannot move/); await approveTrip(t.id, OK)
    await expect(dispatchTrip(t.id, 50000, OK)).rejects.toThrow(/more than/); await dispatchTrip(t.id, 40000, OK); await moveTrip(t.id, 'In Transit', OK)
    await expect(moveTrip(t.id, 'Delayed', OK, '')).rejects.toThrow(/reason/)
    await expect(recordDelivery(t.id, { deliveredQty: 39000, deliveredAt: iso(now - DAY) }, OK)).rejects.toThrow(/after the trip/)
    await expect(recordDelivery(t.id, { deliveredQty: 39000, deliveredAt: iso(now + DAY) }, OK)).rejects.toThrow(/future/)
    const at = Date.now() + 1000; const d = await recordDelivery(t.id, { loadedQty: 1, deliveredQty: 39000, deliveredAt: iso(at) }, OK, at)
    expect(d).toMatchObject({ loadedQty: 40000, varianceQty: 1000, variancePct: 2.5, reconciliation: 'Pending review' }); expect(d.deliveryNo).toMatch(/^DLV-\d{5}$/)
    expect((await Tr(t.id)).status).toBe('Delivered'); expect((await V(v.id)).status).toBe('Available')
    await expect(recordDelivery(t.id, { deliveredQty: 1, deliveredAt: iso(at) }, OK, at)).rejects.toThrow(/cannot move/)
  })
  it('a failed delivery leaves nothing half saved', async () => {
    const v = await truck(); const t = await trip(v); await approveTrip(t.id, OK); await dispatchTrip(t.id, 100, OK); await moveTrip(t.id, 'In Transit', OK); const n = await db.deliveries.count(); const late = Date.now() + 9 * DAY
    await expect(recordDelivery(t.id, { deliveredQty: 100, deliveredAt: iso(late) }, OK, late)).rejects.toThrow(/late/); expect(await db.deliveries.count()).toBe(n); expect((await Tr(t.id)).status).toBe('In Transit')
  })
  it('an investigation closes only when its theft reports are closed', async () => {
    const t = (await db.trips.toArray()).find(t => t.status === 'Under Investigation')!; await expect(closeInvestigation(t.id, 'No loss found', OK)).rejects.toThrow(/Close FTR/)
    for (const r of await db.theft.filter(r => r.tripId === t.id).toArray()) await updateRecord('theft', r.id, { status: 'Closed' }, A)
    await closeInvestigation(t.id, 'No loss found', OK); expect((await Tr(t.id)).status).toBe('Delivered')
  })
})

describe('two people for every approval', () => {
  it('the requester cannot approve, nor anyone who changed the request', async () => {
    const v = await truck(); const t = await trip(v); await expect(approveTrip(t.id, ASK)).rejects.toThrow(/someone else must approve/)
    const edit = rules.tripRecord({ ...t, plannedQty: 30000 }, t, { ...(await ctx()), actor: 'Second', userId: OK }); await updateRecord('trips', t.id, edit, 'Second')
    for (const id of [ASK, OK]) await expect(approveTrip(t.id, id)).rejects.toThrow(/someone else must approve/)
    expect((await Tr(t.id)).status).toBe('Awaiting Approval'); await approveTrip(t.id, 'usr-7'); expect(await Tr(t.id)).toMatchObject({ status: 'Loading', approvedById: 'usr-7', approvedBy: 'Grace Effiong' })
  })
  it('the administrator gets no exception', async () => {
    const t = await trip(await truck()); await db.trips.update(t.id, { preparedBy: ['usr-1'] }); await expect(approveTrip(t.id, 'usr-1')).rejects.toThrow(/someone else/)
  })
  it('checks the account itself: unknown, disabled and wrong role are refused', async () => {
    const t = await trip(await truck()); await expect(approveTrip(t.id, 'nobody')).rejects.toThrow(/Sign in/); await expect(approveTrip(t.id, FIN)).rejects.toThrow(/role cannot/)
    await db.users.update(OK, { status: 'Disabled' }); await expect(approveTrip(t.id, OK)).rejects.toThrow(/Sign in/); await db.users.update(OK, { status: 'Active' })
  })
  it('whoever recorded a delivery cannot approve its shortage', async () => {
    const d = (await db.deliveries.toArray()).find(d => d.reconciliation === 'Pending review')!; await db.deliveries.update(d.id, { recordedById: 'usr-7' }); const x = { cause: 'Documentation error' as const, note: 'Ticket 443 corrected', approve: true }
    await expect(reconcile(d.id, x, 'usr-7')).rejects.toThrow(/You recorded/); expect(await reconcile(d.id, x, FIN)).toBe('Approved')
  })
})

describe('shortages', () => {
  const pend = async () => (await db.deliveries.toArray()).find(d => d.reconciliation === 'Pending review')!
  it('suspected pilferage is investigated before it can be approved', async () => {
    const d = await pend(); const P = 'Suspected pilferage' as const
    await expect(reconcile(d.id, { cause: P, note: 'Seal numbers do not match', approve: true }, FIN)).rejects.toThrow(/must be investigated/)
    expect(await reconcile(d.id, { cause: P, note: '', approve: false }, FIN)).toBe('Under investigation')
    await expect(reconcile(d.id, { cause: P, note: '', approve: true }, FIN)).rejects.toThrow(/what the investigation found/)
    await expect(reconcile(d.id, { cause: 'Documentation error', note: '', approve: true }, FIN)).rejects.toThrow(/what the investigation found/)
    expect(await reconcile(d.id, { cause: P, note: 'Confirmed, report FTR-0001', approve: true }, FIN)).toBe('Approved')
  })
  it('an unexplained shortage or an empty note cannot be approved', async () => {
    const d = await pend(); await expect(reconcile(d.id, { cause: 'Unexplained', note: 'nothing found yet', approve: true }, FIN)).rejects.toThrow(/cannot be approved/)
    await expect(reconcile(d.id, { cause: 'Documentation error', note: ' ', approve: true }, FIN)).rejects.toThrow(/explanation/)
  })
  it('the tolerance setting decides what is flagged, both ways', async () => {
    const all = await db.deliveries.toArray(); const at = (n: number) => all.map(d => withTolerance(d, { PMS: n, AGO: n, ATK: n, LPG: n, CNG: n })); const real = (n: number) => all.filter(d => (d.loadedQty - d.deliveredQty) / d.loadedQty * 100 > n).length
    for (const n of [0.2, 0.5, 2, 5]) expect(at(n).filter(d => d.beyondTolerance)).toHaveLength(real(n))
    expect(all.filter(d => withTolerance(d, DEFAULT_SETTINGS.shortageTolerancePct).beyondTolerance !== d.beyondTolerance)).toHaveLength(0)
    expect(at(0).some(d => d.beyondTolerance && d.reconciliation === 'Auto-cleared')).toBe(false)
  })
  it('refuses settings that make no sense', () => {
    expect(settingsErrors(DEFAULT_SETTINGS)).toEqual([]); expect(settingsErrors({ ...DEFAULT_SETTINGS, riskBands: { lowMax: 20, mediumMax: 5, highMax: 1 } })).toHaveLength(1)
    expect(settingsErrors({ ...DEFAULT_SETTINGS, shortageTolerancePct: { ...DEFAULT_SETTINGS.shortageTolerancePct, PMS: -3 } })).toHaveLength(1)
  })
})

describe('data safety', () => {
  it('never reseeds over existing records, whatever version they are', async () => {
    const d = await createRecord('depots', { name: 'Mine' }, A); const m = (await db.meta.get('seed'))!
    await db.meta.put({ key: 'seed', value: { ...(m.value as object), version: 999 } }); await seedIfEmpty(); expect(await db.depots.get(d.id)).toBeDefined()
    await db.meta.delete('seed'); await seedIfEmpty(); expect(await db.depots.get(d.id)).toBeDefined(); await db.meta.put(m)
  })
  it('keeps records that others depend on, and never reuses a number', async () => {
    const del = (await db.deliveries.toArray())[0]; await expect(deleteRecord('trips', del.tripId, A)).rejects.toThrow(/Cannot delete/)
    const v = await truck(); await expect(deleteRecord('drivers', v.driverId!, A)).rejects.toThrow(/linked vehicles/)
    const make = () => createRecord('actions', { description: 'x' }, A); const a = await make(); await deleteRecord('actions', a.id, A); expect((await make()).actionNo).not.toBe(a.actionNo)
    const many = await Promise.all([make(), make(), make()]); expect(new Set(many.map(m => m.actionNo)).size).toBe(3)
  })
  it('a reset keeps the audit log and says who did it', async () => {
    const before = (await db.audit.toArray()).filter(a => !a.isSample).length; await resetAndSeed(PRESETS[0], 'Boss')
    const after = (await db.audit.toArray()).filter(a => !a.isSample); expect(after).toHaveLength(before + 1); expect(after.some(a => a.action === 'RESET' && a.actor === 'Boss')).toBe(true)
  })
})
