/** One definition of each figure. Every page, alert and export uses these, so two screens can never disagree. */
import type { PriceRow } from '@/config/settings'
import { DAY, groupBy, lagosDay, sum } from '@/lib/util'
import type * as T from './types'

/** Price in force on that day. Days before the first listed price use the earliest one. */
export function priceAt(product: T.ProductCode, at: string, prices: PriceRow[]): number {
  const day = lagosDay(at); let best: PriceRow | undefined, first: PriceRow | undefined
  for (const p of prices) { if (p.product !== product) continue; if (!first || p.from < first.from) first = p; if (p.from <= day && (!best || p.from >= best.from)) best = p }
  return (best ?? first)?.price ?? 0
}

/** Shortages, normal variance and over-deliveries are kept apart. A gain on one load never hides a loss on another. */
export function deliveryStats(rows: T.Delivery[], trips: Map<string, T.Trip>, prices: PriceRow[]) {
  const value = (x: T.Delivery) => Math.abs(x.varianceQty) * priceAt(x.product, x.deliveredAt, prices)
  const short = rows.filter(x => x.beyondTolerance && x.varianceQty > 0), over = rows.filter(x => x.beyondTolerance && x.varianceQty < 0)
  const timed = rows.filter(x => trips.has(x.tripId)); const onTime = timed.filter(x => new Date(x.deliveredAt).getTime() <= new Date(trips.get(x.tripId)!.expectedArrival).getTime()).length
  return {
    n: rows.length, short, over, shortValue: sum(short.map(value)), overValue: sum(over.map(value)), normalValue: sum(rows.filter(x => !x.beyondTolerance && x.varianceQty > 0).map(value)),
    onTime, onTimeRate: timed.length ? (onTime / timed.length) * 100 : null, shortRate: rows.length ? (short.length / rows.length) * 100 : null, pending: rows.filter(isPending).length,
  }
}
export const isPending = (x: T.Delivery) => x.reconciliation === 'Pending review' || x.reconciliation === 'Under investigation'
export const isOpenTheft = (t: T.TheftReport) => t.status === 'Reported' || t.status === 'Under investigation'
/** Reports that were looked into and not upheld do not count towards the value. */
export const theftValue = (rows: T.TheftReport[]) => sum(rows.filter(t => t.status !== 'Not substantiated').map(t => t.estValue))

/** Documents that count: the latest of each type, for vehicles and drivers still in use. Replaced ones are left out. */
export function currentDocs(d: { compliance: T.ComplianceDoc[]; vehicles: T.Vehicle[]; drivers: T.Driver[] }): T.ComplianceDoc[] {
  const gone = new Set([...d.vehicles.filter(v => v.status === 'Inactive').map(v => v.id), ...d.drivers.filter(x => x.employment === 'Terminated').map(x => x.id)]); const best = new Map<string, T.ComplianceDoc>()
  for (const c of d.compliance) { if (gone.has(c.entityId)) continue; const k = c.entityId + '|' + c.type, b = best.get(k); if (!b || c.expiresAt > b.expiresAt) best.set(k, c) }
  return [...best.values()]
}

export interface ServiceDue { vehicle: T.Vehicle; dueAt: string; record: T.Maintenance }
/** When each vehicle's next preventive service falls due, worked out from dates and not from a status someone typed. */
export function servicesDue(d: { maintenance: T.Maintenance[]; vehicles: T.Vehicle[] }): ServiceDue[] {
  const by = groupBy(d.maintenance.filter(m => m.type === 'Preventive'), m => m.vehicleId); const out: ServiceDue[] = []
  for (const vehicle of d.vehicles) {
    if (vehicle.status === 'Inactive') continue
    const rows = by.get(vehicle.id) ?? []; const done = rows.filter(m => m.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!))[0]
    const record = done ?? [...rows].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0]
    if (record) out.push({ vehicle, record, dueAt: done ? done.nextDueDate : record.scheduledAt })
  }
  return out.sort((a, b) => a.dueAt.localeCompare(b.dueAt))
}
export const overdueServices = (d: { maintenance: T.Maintenance[]; vehicles: T.Vehicle[] }, now: number) => servicesDue(d).filter(s => new Date(s.dueAt).getTime() < now)

export const REPEAT_FAULTS = 3
/** Vehicles with three or more faults in the last 90 days, worst first. */
export function repeatFaults(faults: T.Fault[], now: number) {
  return [...groupBy(faults.filter(f => now - new Date(f.reportedAt).getTime() < 90 * DAY), f => f.vehicleId)].filter(([, v]) => v.length >= REPEAT_FAULTS)
    .map(([id, v]) => ({ id, n: v.length, cost: sum(v.map(x => x.repairCost)), down: sum(v.map(x => x.downtimeHours)) })).sort((a, b) => b.n - a.n || b.cost - a.cost)
}

/** Share of all available vehicle hours in the period that were spent on a trip. Overlapping trips count once. */
export function vehicleHoursPct(vehicles: T.Vehicle[], trips: T.Trip[], since: number, now: number) {
  const fleet = new Set(vehicles.filter(v => v.status !== 'Inactive').map(v => v.id)); let used = 0
  const moved = trips.filter(t => fleet.has(t.vehicleId) && !['Scheduled', 'Awaiting Approval', 'Loading', 'Cancelled'].includes(t.status))
  for (const rows of groupBy(moved, t => t.vehicleId).values()) {
    let end = since
    for (const t of [...rows].sort((a, b) => a.dispatchAt.localeCompare(b.dispatchAt))) { const a = Math.max(end, new Date(t.dispatchAt).getTime()), b = Math.min(now, t.actualArrival ? new Date(t.actualArrival).getTime() : now); if (b > a) { used += b - a; end = b } }
  }
  return fleet.size ? (used / (fleet.size * (now - since))) * 100 : 0
}

/** 95% range for a rate (Wilson). Three in sixteen could really be 7% or 43%, and the page should say so. */
export function rateRange(k: number, n: number): [number, number] {
  if (!n) return [0, 0]
  const z = 1.96, p = k / n, c = p + (z * z) / (2 * n), w = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n)), q = 1 + (z * z) / n
  return [Math.max(0, ((c - w) / q) * 100), Math.min(100, ((c + w) / q) * 100)]
}

export const DEFINITIONS: [string, string][] = [
  ['Deliveries completed', 'Every delivery recorded in the period, by delivery date.'],
  ['On-time delivery', 'Deliveries that arrived by the expected time, out of all deliveries in the period. Trips still on the road are not counted.'],
  ['Shortage', 'A delivery that is short by more than the tolerance set for its product. Over-deliveries are counted separately.'],
  ['Shortage value', 'The full quantity missing on those deliveries, at the price in force on the delivery date. Normal variance within tolerance is not included.'],
  ['Theft value', 'The estimate on each theft report, leaving out reports found not substantiated. A stolen load is often a short delivery too, so do not add theft and shortage values together.'],
  ['On trip now', 'Vehicles on a trip at this moment, out of those on a trip or available.'],
  ['Vehicle hours used', 'Time spent on trips in the period, out of all hours for vehicles that are not inactive.'],
  ['Service overdue', 'Vehicles whose next preventive service date has passed.'],
  ['Expired documents', 'The latest document of each type that has expired. Replaced documents and inactive vehicles are left out.'],
]
