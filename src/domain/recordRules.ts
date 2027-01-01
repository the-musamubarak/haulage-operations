/**
 * What the system fills in when a record is saved. `prev` is the stored record on an edit and undefined on a create.
 * Rule: an edit may only touch a derived field when the input it depends on has changed. Anything else rewrites history.
 */
import { riskLevel, type AppSettings } from '@/config/settings'
import { CITY_LIST } from '@/data/geo'
import { DAY, HOUR, haversineKm, iso } from '@/lib/util'
import { loadProblems } from './eligibility'
import { priceAt } from './metrics'
import type * as T from './types'

type X = Record<string, any>
export interface RuleCtx { vehicles: T.Vehicle[]; depots: T.Depot[]; trips: T.Trip[]; settings: AppSettings; actor: string; userId: string; now: number }

export function vehicleRecord(x: X, prev?: T.Vehicle): X {
  const out: X = { ...x, driverId: x.driverId || null }
  if (!prev || x.category !== prev.category) {
    out.unit = x.category === 'Tanker 6x4' ? 'L' : 'kg'
    out.products = x.category === 'LPG bulk carrier' ? ['LPG'] : x.category === 'CNG trailer' ? ['CNG'] : ['PMS', 'AGO']
  }
  return out
}

export function faultRecord(x: X, prev: T.Fault | undefined, c: RuleCtx): X {
  const out: X = { ...x, grounded: x.severity === 'Safety-critical' && x.status !== 'Fixed', fixedAt: x.status === 'Fixed' ? prev?.fixedAt ?? iso(c.now) : null }
  if (!prev || x.vehicleId !== prev.vehicleId) { const v = c.vehicles.find(v => v.id === x.vehicleId); Object.assign(out, { depotId: v?.depotId, driverId: v?.driverId ?? null, tripId: null }) }
  return out
}

/** The one trip this vehicle was on that day, if there is exactly one. */
function tripOn(trips: T.Trip[], vehicleId: string, at: string) {
  const t = new Date(at).getTime(), from = t - DAY / 2, to = t + DAY / 2
  const m = trips.filter(x => x.vehicleId === vehicleId && !['Cancelled', 'Scheduled', 'Awaiting Approval'].includes(x.status) && new Date(x.dispatchAt).getTime() <= to && new Date(x.actualArrival ?? x.expectedArrival).getTime() >= from)
  return m.length === 1 ? m[0] : undefined
}

export function theftRecord(x: X, prev: T.TheftReport | undefined, c: RuleCtx): X {
  const out: X = { ...x }
  if (!prev) Object.assign(out, { reportedAt: iso(c.now), reportedBy: c.actor })
  if (!prev || x.vehicleId !== prev.vehicleId) {
    const v = c.vehicles.find(v => v.id === x.vehicleId); const t = tripOn(c.trips, x.vehicleId, x.occurredAt)
    Object.assign(out, { tripId: t?.id ?? null, driverId: t?.driverId ?? v?.driverId ?? null, depotId: t?.depotId ?? v?.depotId })
  }
  if (!out.pinned && (!prev || x.state !== prev.state || prev.pinned)) { const city = CITY_LIST.find(p => p.state === x.state)!; Object.assign(out, { lat: city.lat, lng: city.lng }) }
  if (!prev || x.estQty !== prev.estQty || x.product !== prev.product) out.estValue = Math.round(x.estQty * priceAt(x.product, x.occurredAt, c.settings.prices))
  return out
}

export function incidentRecord(x: X, prev: T.Incident | undefined, c: RuleCtx): X {
  if (prev && x.vehicleId === prev.vehicleId) return x
  const v = c.vehicles.find(v => v.id === x.vehicleId)
  return { ...x, depotId: v?.depotId, driverId: v?.driverId ?? null, state: c.depots.find(p => p.id === v?.depotId)?.state ?? '' }
}

export const riskRecord = (x: X, c: Pick<RuleCtx, 'settings'>): X =>
  ({ ...x, inherent: x.likelihood * x.impact, residual: x.residualL * x.residualI, level: riskLevel(x.residualL * x.residualI, c.settings.riskBands) })

export function actionRecord(x: X, prev: T.Action | undefined, c: Pick<RuleCtx, 'now'>): X {
  const out: X = { ...x }
  if (!prev) out.assignedAt = iso(c.now)
  if (!prev || x.department !== prev.department) out.owner = x.department + ' lead'
  return out
}

/** Work is done when it is marked done, never in the future. A past job entered late takes its scheduled date. */
export function maintenanceRecord(x: X, prev: T.Maintenance | undefined, c: Pick<RuleCtx, 'now'>): X {
  if (x.status !== 'Completed') return { ...x, doneAt: null }
  return { ...x, doneAt: prev ? prev.doneAt ?? iso(c.now) : iso(Math.min(c.now, new Date(x.scheduledAt).getTime())) }
}

/** Trips can only be edited before approval, so everything that depends on the vehicle or route is worked out again. */
export function tripRecord(x: X, prev: T.Trip | undefined, c: RuleCtx): X {
  const v = c.vehicles.find(v => v.id === x.vehicleId)!
  if (prev && ['vehicleId', 'clientId', 'destCity', 'dispatchAt', 'product', 'plannedQty'].every(k => x[k] === (prev as any)[k])) return x
  const dep = c.depots.find(p => p.id === v.depotId)!; const city = CITY_LIST.find(p => p.city === x.destCity)!
  const distanceKm = Math.max(40, Math.round(haversineKm([dep.lat, dep.lng], [city.lat, city.lng]) * 1.3))
  return { ...x, driverId: v.driverId, depotId: dep.id, destState: city.state, destLat: city.lat, destLng: city.lng, distanceKm,
    expectedArrival: iso(new Date(x.dispatchAt).getTime() + (distanceKm / 50 + 3) * HOUR), status: 'Awaiting Approval', requestedBy: prev?.requestedBy ?? c.actor, preparedBy: [...new Set([...(prev?.preparedBy ?? []), c.userId])], ...(prev ? {} : { actualArrival: null, delayReason: '' }) }
}
export function tripErrors(x: X, prev: T.Trip | undefined, c: RuleCtx): Record<string, string> {
  const e: Record<string, string> = {}; const v = c.vehicles.find(v => v.id === x.vehicleId); if (!v) return { vehicleId: 'Choose a vehicle' }
  if (!v.driverId) e.vehicleId = `${v.fleetId} has no driver. Assign one in Fleet management first.`
  Object.assign(e, loadProblems(v, x.product, x.plannedQty))
  if (x.dispatchAt !== prev?.dispatchAt && new Date(x.dispatchAt).getTime() < c.now - DAY) e.dispatchAt = 'Dispatch date cannot be in the past'
  return e
}
export function vehicleErrors(x: X, prev: T.Vehicle | undefined, c: Pick<RuleCtx, 'vehicles' | 'trips'>, active: (t: T.Trip) => boolean): Record<string, string> {
  const e: Record<string, string> = {}; const norm = (s: string) => s.replace(/[^a-z0-9]/gi, '').toUpperCase(); const others = c.vehicles.filter(v => v.id !== prev?.id)
  const same = others.find(v => norm(v.plate) === norm(x.plate)); if (same) e.plate = `${same.fleetId} already has this registration number`
  const dv = x.driverId && x.driverId !== prev?.driverId && others.find(v => v.driverId === x.driverId); if (dv) e.driverId = `This driver is already assigned to ${dv.fleetId}`
  const t = prev && c.trips.find(t => t.vehicleId === prev.id && active(t))
  if (t && x.status !== prev.status) e.status = `${prev.fleetId} is on ${t.tripNo}. Finish or cancel that trip first.`
  if (t && (x.driverId || null) !== prev.driverId) e.driverId = `${prev.fleetId} is on ${t.tripNo}. The driver cannot change until it finishes.`
  if (x.status === 'On Trip' && prev?.status !== 'On Trip') e.status = 'A vehicle goes on trip when its trip is approved in Dispatch'
  return e
}
