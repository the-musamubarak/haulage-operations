/** The only place a trip changes state. Each step re-reads the database and saves the trip, the vehicle and the audit entries together. */
import { RuleError } from './errors'
import { TRANSITIONS } from '@/domain/tripStates'
import { db } from './db'
import { atomic, createRecord, updateRecord } from './repo'
import { DEFAULT_SETTINGS, type AppSettings } from '@/config/settings'
import { dispatchBlockers, isActiveTrip } from '@/domain/eligibility'
import { isBeyond, variance } from '@/domain/variance'
import { iso } from '@/lib/util'
import { mayWrite } from '@/domain/roles'
import type { AppUser, Delivery, ShortageCause, Trip, TripStatus } from '@/domain/types'

/** Reads the account from the database, so the rules hold whatever a page shows or hides. */
async function signedIn(userId: string, ...mods: string[]): Promise<AppUser> {
  const u = await db.users.get(userId); if (!u || u.status !== 'Active') throw new RuleError('Sign in again to do this.')
  if (!mods.some(m => mayWrite(u.role, m))) throw new RuleError('Your role cannot do this.')
  return u
}
async function load(id: string, to: TripStatus): Promise<Trip> {
  const t = await db.trips.get(id); if (!t) throw new RuleError('This trip no longer exists.')
  if (!TRANSITIONS[t.status].includes(to)) throw new RuleError(`${t.tripNo} is ${t.status.toLowerCase()}, so it cannot move to ${to.toLowerCase()}.`)
  return t
}
const need = (s: string | undefined, what: string) => { const v = (s ?? '').trim(); if (v.length < 5) throw new RuleError(`${what} (at least 5 characters).`); return v }
async function releaseVehicle(t: Trip, actor: string) {
  const v = await db.vehicles.get(t.vehicleId); if (!v || v.status !== 'On Trip') return
  const busy = await db.trips.where('vehicleId').equals(v.id).filter(x => x.id !== t.id && isActiveTrip(x)).count()
  if (!busy) await updateRecord('vehicles', v.id, { status: 'Available' }, actor, { note: `Released from ${t.tripNo}` })
}

export const approveTrip = (id: string, userId: string, now = Date.now()) => atomic(async () => {
  const me = await signedIn(userId, 'dispatch'), actor = me.name; const trip = await load(id, 'Loading')
  if (trip.preparedBy?.includes(me.id)) throw new RuleError(`You requested or changed ${trip.tripNo}, so someone else must approve it.`)
  const vehicle = await db.vehicles.get(trip.vehicleId); if (!vehicle) throw new RuleError('The vehicle on this trip no longer exists.')
  const b = dispatchBlockers({ vehicle, driver: await db.drivers.get(trip.driverId), docs: await db.compliance.toArray(), faults: await db.faults.toArray(), trips: await db.trips.toArray(), maintenance: await db.maintenance.toArray(), now, trip })
  if (b.length) throw new RuleError(`Cannot approve ${trip.tripNo}: ${b.join('; ')}`)
  await updateRecord('trips', id, { status: 'Loading', approvedBy: actor, approvedById: me.id, approvedAt: iso(now) }, actor)
  await updateRecord('vehicles', vehicle.id, { status: 'On Trip' }, actor, { note: `Assigned to ${trip.tripNo}` })
})

export const cancelTrip = (id: string, reason: string, userId: string) => atomic(async () => {
  const actor = (await signedIn(userId, 'dispatch', 'trips')).name; const t = await load(id, 'Cancelled'); const r = need(reason, 'Give a reason for cancelling')
  await updateRecord('trips', id, { status: 'Cancelled', cancelReason: r }, actor); await releaseVehicle(t, actor)
})

/** Loading is finished and the truck leaves. The loaded quantity is fixed here, before anyone knows what will be delivered. */
export const dispatchTrip = (id: string, loadedQty: number, userId: string, now = Date.now()) => atomic(async () => {
  const actor = (await signedIn(userId, 'trips')).name; const t = await load(id, 'Dispatched'); const v = await db.vehicles.get(t.vehicleId)
  if (!(loadedQty > 0)) throw new RuleError('Enter the quantity loaded.')
  if (v && loadedQty > v.capacity) throw new RuleError(`The quantity loaded is more than ${v.fleetId} can hold (${v.capacity.toLocaleString('en-NG')} ${v.unit}).`)
  const dur = new Date(t.expectedArrival).getTime() - new Date(t.dispatchAt).getTime()
  await updateRecord('trips', id, { status: 'Dispatched', loadedQty, dispatchAt: iso(now), expectedArrival: iso(now + dur) }, actor)
})

export const moveTrip = (id: string, to: 'In Transit' | 'Delayed', userId: string, reason?: string) => atomic(async () => {
  const actor = (await signedIn(userId, 'trips')).name; await load(id, to); await updateRecord('trips', id, to === 'Delayed' ? { status: to, delayReason: need(reason, 'Give the reason for the delay') } : { status: to }, actor)
})

export const closeInvestigation = (id: string, outcome: string, userId: string) => atomic(async () => {
  const actor = (await signedIn(userId, 'trips')).name; const t = await load(id, 'Delivered'); if (t.status !== 'Under Investigation') throw new RuleError(`${t.tripNo} is not under investigation.`)
  const open = await db.theft.filter(x => x.tripId === id && ['Reported', 'Under investigation'].includes(x.status)).toArray()
  if (open.length) throw new RuleError(`Close ${open.map(o => o.reportNo).join(', ')} first.`)
  await updateRecord('trips', id, { status: 'Delivered' }, actor, { note: 'Outcome: ' + need(outcome, 'Record the outcome') })
})

export interface DeliveryInput { loadedQty?: number; deliveredQty: number; deliveredAt: string; delayReason?: string }
export const recordDelivery = (id: string, x: DeliveryInput, userId: string, now = Date.now()) => atomic(async () => {
  const me = await signedIn(userId, 'trips'), actor = me.name; const t = await load(id, 'Delivered'); if (t.status === 'Under Investigation') throw new RuleError('Close the investigation instead.')
  const v = await db.vehicles.get(t.vehicleId); const loadedQty = t.loadedQty ?? x.loadedQty ?? 0; const left = new Date(t.dispatchAt).getTime()
  // The form picks a time to the minute, so a delivery in the same minute as dispatch counts as at dispatch.
  let at = new Date(x.deliveredAt).getTime(); if (at < left && at >= left - 60_000) at = left
  if (!(loadedQty > 0)) throw new RuleError('Enter the quantity loaded.')
  if (!(x.deliveredQty >= 0)) throw new RuleError('Enter the quantity delivered.')
  if (v && Math.max(loadedQty, x.deliveredQty) > v.capacity) throw new RuleError(`A quantity is more than ${v.fleetId} can hold (${v.capacity.toLocaleString('en-NG')} ${v.unit}).`)
  if (!(at >= left)) throw new RuleError('Delivery time must be after the trip was dispatched.')
  if (at > now + 60_000) throw new RuleError('Delivery time cannot be in the future.')
  const settings = { ...DEFAULT_SETTINGS, ...((await db.meta.get('settings'))?.value as Partial<AppSettings>) }
  const depot = await db.depots.get(t.depotId); const beyondTolerance = isBeyond({ loadedQty, deliveredQty: x.deliveredQty, product: t.product }, settings.shortageTolerancePct)
  const row = await createRecord('deliveries', {
    tripId: t.id, vehicleId: t.vehicleId, driverId: t.driverId, depotId: t.depotId, clientId: t.clientId, product: t.product, destState: t.destState, route: `${depot?.city ?? '—'} → ${t.destCity}`,
    loadedQty, deliveredQty: x.deliveredQty, ...variance(loadedQty, x.deliveredQty), deliveredAt: iso(at), beyondTolerance, reconciliation: beyondTolerance ? 'Pending review' : 'Auto-cleared', cause: null, explanation: '', recordedBy: actor, recordedById: me.id,
  }, actor) as Delivery
  const late = at > new Date(t.expectedArrival).getTime(); const reason = (x.delayReason ?? '').trim() || t.delayReason
  if (late && !reason) throw new RuleError('This delivery is late. Give the reason for the delay.')
  await updateRecord('trips', id, { status: 'Delivered', loadedQty, actualArrival: iso(at), delayReason: reason }, actor)
  await releaseVehicle(t, actor); return row
})

/**
 * Saves the outcome of a shortage review. Suspected pilferage always goes to investigation first, and can only be
 * approved afterwards, with the findings written down. An unexplained shortage cannot be approved at all.
 */
export const reconcile = (id: string, x: { cause: ShortageCause | ''; note: string; approve: boolean }, userId: string) => atomic(async () => {
  const me = await signedIn(userId, 'deliveries'); const r = await db.deliveries.get(id); if (!r) throw new RuleError('This delivery no longer exists.')
  if (r.reconciliation === 'Approved') throw new RuleError(`${r.deliveryNo} has already been approved.`)
  if (!x.cause) throw new RuleError('Select a cause.')
  const note = x.note.trim(); let status: Delivery['reconciliation']
  if (x.approve) {
    if (r.recordedById === me.id) throw new RuleError(`You recorded ${r.deliveryNo}, so someone else must approve it.`)
    if (x.cause === 'Unexplained') throw new RuleError('An unexplained shortage cannot be approved. Find the cause, or save it for review.')
    if (x.cause === 'Suspected pilferage' && r.reconciliation !== 'Under investigation') throw new RuleError('Suspected pilferage must be investigated before it can be approved. Open an investigation first.')
    if (r.reconciliation === 'Under investigation' && note === r.explanation.trim()) throw new RuleError('Write down what the investigation found before closing it.')
    if (note.length < 10) throw new RuleError('Write an explanation with an evidence reference (at least 10 characters).')
    status = 'Approved'
  } else {
    if (r.reconciliation === 'Under investigation' && x.cause !== 'Suspected pilferage' && note === r.explanation.trim()) throw new RuleError('Explain why this is no longer suspected pilferage.')
    status = x.cause === 'Suspected pilferage' ? 'Under investigation' : x.cause === 'Unexplained' ? 'Pending review' : 'Explained'
    if (status === 'Explained' && note.length < 10) throw new RuleError('Write an explanation with an evidence reference (at least 10 characters).')
  }
  await updateRecord('deliveries', id, { cause: x.cause, explanation: note, reconciliation: status, ...(status === 'Approved' ? { approvedBy: me.name, approvedById: me.id } : {}) }, me.name); return status
})
