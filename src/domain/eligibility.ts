import type { ComplianceDoc, Driver, Fault, Maintenance, Trip, TripStatus, Vehicle } from './types'

/** A trip in one of these states is holding its vehicle and driver. */
export const ACTIVE_TRIP: TripStatus[] = ['Loading', 'Dispatched', 'In Transit', 'Delayed']
export const isActiveTrip = (t: Trip) => ACTIVE_TRIP.includes(t.status)
export const REQUIRED_VEHICLE_DOCS = ['Vehicle registration', 'Insurance', 'Roadworthiness certificate']
export const DRIVER_LICENCE_DOC = "Driver's licence"

export interface EligibilityInput {
  vehicle: Vehicle
  driver: Driver | undefined
  docs: ComplianceDoc[]
  faults: Fault[]
  trips: Trip[]
  maintenance: Maintenance[]
  now: number
  /** The trip being approved. Omit to check the vehicle on its own. */
  trip?: Trip
}

/** The document that counts is the one with the latest expiry, so a renewal replaces the old one. */
export function latestDoc(docs: ComplianceDoc[], entityId: string, type: string): ComplianceDoc | undefined {
  let best: ComplianceDoc | undefined
  for (const d of docs) if (d.entityId === entityId && d.type === type && (!best || d.expiresAt > best.expiresAt)) best = d
  return best
}

/** Problems with the load itself: wrong product for the vehicle, or more than it can carry. */
export function loadProblems(v: Vehicle, product: string, qty: number): { product?: string; plannedQty?: string } {
  const out: { product?: string; plannedQty?: string } = {}
  if (!(v.products as string[]).includes(product)) out.product = `${v.fleetId} cannot carry ${product} (carries ${v.products.join(', ')})`
  if (!(qty > 0)) out.plannedQty = 'Quantity must be more than zero'
  else if (qty > v.capacity) out.plannedQty = `${qty.toLocaleString('en-NG')} ${v.unit} is more than the capacity of ${v.fleetId} (${v.capacity.toLocaleString('en-NG')} ${v.unit})`
  return out
}

/** Single implementation of "can this vehicle be dispatched?". Returns blocking reasons (empty = eligible). */
export function dispatchBlockers({ vehicle: v, driver, docs, faults, trips, maintenance, now, trip }: EligibilityInput): string[] {
  const out: string[] = []
  const expired = (iso: string) => !(new Date(iso).getTime() >= now)
  if (v.status !== 'Available') out.push(`Vehicle status is ${v.status}`)
  for (const type of REQUIRED_VEHICLE_DOCS) {
    const d = latestDoc(docs, v.id, type)
    if (!d) out.push(`${type} is not on record`)
    else if (expired(d.expiresAt)) out.push(`${type} expired`)
  }
  if (faults.some(f => f.vehicleId === v.id && f.severity === 'Safety-critical' && f.status !== 'Fixed')) out.push('Open safety-critical fault')
  if (maintenance.some(m => m.vehicleId === v.id && m.status === 'In progress')) out.push('Maintenance work is in progress')
  const other = trips.filter(t => t.id !== trip?.id && isActiveTrip(t))
  const busyV = other.find(t => t.vehicleId === v.id)
  if (busyV) out.push(`Vehicle is already on ${busyV.tripNo}`)
  if (!driver) out.push('No driver assigned')
  else {
    const lic = latestDoc(docs, driver.id, DRIVER_LICENCE_DOC)
    if (expired(driver.licenceExpiry) || (lic && expired(lic.expiresAt))) out.push("Driver's licence expired")
    if (driver.employment !== 'Active') out.push(`Driver is ${driver.employment.toLowerCase()}`)
    const busyD = other.find(t => t.driverId === driver.id)
    if (busyD) out.push(`Driver is already on ${busyD.tripNo}`)
  }
  if (trip) { const l = loadProblems(v, trip.product, trip.plannedQty); if (l.product) out.push(l.product); if (l.plannedQty) out.push(l.plannedQty) }
  return out
}
