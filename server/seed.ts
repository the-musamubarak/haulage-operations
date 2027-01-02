import { db } from './db'
import type * as T from '@/domain/types'
import { DAY, HOUR, haversineKm, iso, mulberry32 } from '@/lib/util'
import { DEFAULT_SETTINGS, PRODUCTS, riskLevel } from '@/config/settings'

import demoRoutes from './demoRoutes.json'
import { PRESETS, type SeedPreset } from '@/config/presets'
export const SEED_VERSION = 1

const DEPOTS = [
  ['Lagos depot', 'Lagos', 'Lagos', 6.45, 3.36], ['Port Harcourt depot', 'Port Harcourt', 'Rivers', 4.78, 7.0],
  ['Warri depot', 'Warri', 'Delta', 5.52, 5.75], ['Abuja depot', 'Suleja', 'Niger', 9.18, 7.18],
  ['Kaduna depot', 'Kaduna', 'Kaduna', 10.52, 7.44], ['Kano depot', 'Kano', 'Kano', 12.0, 8.52],
] as const
const DESTS: [string, string, number, number][] = [
  ['Ibadan', 'Oyo', 7.38, 3.95], ['Abeokuta', 'Ogun', 7.16, 3.35], ['Ilorin', 'Kwara', 8.5, 4.55], ['Osogbo', 'Osun', 7.77, 4.56],
  ['Akure', 'Ondo', 7.25, 5.19], ['Benin City', 'Edo', 6.34, 5.63], ['Asaba', 'Delta', 6.2, 6.73], ['Onitsha', 'Anambra', 6.14, 6.79],
  ['Enugu', 'Enugu', 6.45, 7.5], ['Owerri', 'Imo', 5.48, 7.03], ['Aba', 'Abia', 5.11, 7.37], ['Uyo', 'Akwa Ibom', 5.04, 7.93],
  ['Calabar', 'Cross River', 4.95, 8.33], ['Makurdi', 'Benue', 7.73, 8.52], ['Lokoja', 'Kogi', 7.8, 6.74], ['Abuja', 'FCT', 9.06, 7.49],
  ['Minna', 'Niger', 9.61, 6.55], ['Jos', 'Plateau', 9.92, 8.89], ['Kaduna', 'Kaduna', 10.52, 7.44], ['Zaria', 'Kaduna', 11.08, 7.72],
  ['Kano', 'Kano', 12.0, 8.52], ['Katsina', 'Katsina', 12.99, 7.6], ['Sokoto', 'Sokoto', 13.06, 5.24], ['Gusau', 'Zamfara', 12.17, 6.66],
  ['Bauchi', 'Bauchi', 10.31, 9.84], ['Gombe', 'Gombe', 10.29, 11.17], ['Yola', 'Adamawa', 9.2, 12.48], ['Maiduguri', 'Borno', 11.85, 13.16],
  ['Lafia', 'Nasarawa', 8.49, 8.52], ['Jalingo', 'Taraba', 8.89, 11.36], ['Birnin Kebbi', 'Kebbi', 12.45, 4.2], ['Damaturu', 'Yobe', 11.75, 11.96],
  ['Port Harcourt', 'Rivers', 4.78, 7.0], ['Lagos', 'Lagos', 6.45, 3.36], ['Warri', 'Delta', 5.52, 5.75],
]
const FIRST = ['Ibrahim', 'Chinedu', 'Emeka', 'Yusuf', 'Tunde', 'Sani', 'Abubakar', 'Segun', 'Ifeanyi', 'Bello', 'Danjuma', 'Okon', 'Uche', 'Garba', 'Aliyu', 'Femi', 'Nuhu', 'Kelvin', 'Sunday', 'Peter', 'Hassan', 'Dauda', 'Gideon', 'Kabiru', 'Monday', 'Isa', 'Samson', 'Lawal']
const LAST = ['Adeyemi', 'Okafor', 'Bello', 'Lawal', 'Abdullahi', 'Eze', 'Suleiman', 'Okeke', 'Garba', 'Danladi', 'Ogunleye', 'Mohammed', 'Usman', 'Nwosu', 'Idris', 'Balogun', 'Akpan', 'Yakubu', 'Ojo', 'Salisu', 'Umar', 'Ekong', 'Audu']
const MAKES: [string, string][] = [['FAW', 'J5P 6x4'], ['FAW', 'CA4250'], ['Dongfeng', 'KL 6x4'], ['Dongfeng', 'DFH4180'], ['Howo', 'A7 6x4'], ['DAF', 'CF 85'], ['Mack', 'Granite']]
const DELAY_REASONS = ['Road congestion', 'Poor road condition', 'Breakdown en route', 'Loading delay at depot', 'Security checkpoint delay', 'Flooding / weather', 'Driver rest stop', 'Awaiting depot clearance']
const FAULT_SYS: [T.FaultSystem, number, string[]][] = [
  ['Tyres & wheels', 22, ['Burst tyre', 'Worn tread below limit', 'Wheel stud failure']], ['Engine', 14, ['Overheating', 'Loss of power', 'Oil pressure warning']],
  ['Brakes', 12, ['Brake pads worn', 'Air pressure leak in brake line', 'Reduced braking efficiency']], ['Electrical', 10, ['Alternator failure', 'Starter motor fault', 'Battery not holding charge']],
  ['Suspension', 9, ['Broken leaf spring', 'Worn bushings']], ['Tanker valves & pump', 8, ['Bottom-valve seepage', 'Dip-hatch seal damaged', 'Pump coupling leak']],
  ['Lighting', 8, ['Tail lamp failure', 'Reflective tape missing']], ['GPS / tracker', 7, ['Tracker offline', 'Tracker power cable cut']],
  ['Transmission', 6, ['Gear slipping', 'Clutch failure']], ['Cooling', 6, ['Radiator leak', 'Fan belt failure']], ['Fuel system', 5, ['Fuel pump fault', 'Injector blockage']], ['Steering', 3, ['Excess play in steering', 'Power steering leak']],
]
const THEFT_TYPES: [T.TheftType, number][] = [['Siphoning in transit', 28], ['Unauthorised discharge', 22], ['Seal tampering', 20], ['Short delivery with broken seal', 12], ['Armed robbery / hijack', 8], ['Depot loss', 10]]
const CAUSES: [T.ShortageCause, number][] = [['Metering / temperature', 25], ['Decanting / ullage', 15], ['Loading short-fill', 15], ['Documentation error', 12], ['Suspected pilferage', 18], ['Unexplained', 15]]
const INC_CATS = ['Road traffic accident', 'Vehicle breakdown', 'Fuel leakage', 'Product spillage', 'Near miss', 'Driver misconduct', 'Route deviation', 'Delivery discrepancy', 'Security incident', 'Fire outbreak', 'Environmental incident']
const OWNERS = ['Fleet Manager', 'Dispatch Officer', 'Operations Manager', 'HSSE Officer', 'Maintenance Officer', 'Finance Officer', 'HR Officer', 'Depot Manager']
const DEPTS = ['Fleet', 'Dispatch', 'Operations', 'HSSE', 'Maintenance', 'Finance', 'HR', 'Depot management']

/** Replaces the records with the demo records. Accounts and real audit entries are kept, so nobody loses their sign-in, unless `wipe` is set, which only the demo does. */
export const resetAndSeed = (preset: SeedPreset = PRESETS[1], actor?: string, wipe = false) => db.transaction(async () => {
  const data = generate(preset); const at = new Date().toISOString(); const people = wipe ? [] : await db.users.toArray(); const audit = wipe ? [] : (await db.audit.toArray()).filter(a => !a.isSample)
  for (const t of db.tables) await t.clear()
  for (const [name, rows] of Object.entries(data)) await (db as any)[name].bulkAdd(name === 'users' ? [...people, ...data.users.filter(u => !people.some(p => p.id === u.id))] : rows)
  await db.audit.bulkAdd(audit)
  if (actor) await db.audit.add({ id: 'aud-' + crypto.randomUUID().slice(0, 13), createdAt: at, updatedAt: at, isSample: false, actor, action: 'RESET', entity: 'database', entityId: '-', detail: `Replaced all records with demo records "${preset.label}"` })
  await db.meta.put({ key: 'seed', value: { ...preset, version: SEED_VERSION, at } }); await db.meta.put({ key: 'settings', value: DEFAULT_SETTINGS })
})
/** Never replaces existing records on start-up, whatever version they came from. */
export async function seedIfEmpty(preset = PRESETS[1]) {
  for (const t of db.tables) if (await t.count()) return
  await resetAndSeed(preset)
}

export function generate(P: SeedPreset) {
  const r = mulberry32(P.seed)
  const now = Date.now()
  const int = (a: number, b: number) => Math.floor(r() * (b - a + 1)) + a
  const pick = <X,>(a: readonly X[]) => a[Math.floor(r() * a.length)]
  const chance = (p: number) => r() < p
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
  const wpick = <X,>(a: readonly (readonly [X, number, ...any[]])[]) => { let t = r() * a.reduce((s, x) => s + x[1], 0); for (const x of a) { t -= x[1]; if (t <= 0) return x } return a[a.length - 1] }
  const base = (id: string, at = now) => ({ id, createdAt: iso(at), updatedAt: iso(at), isSample: true })
  const pad = (n: number, w: number) => String(n).padStart(w, '0')

  const depots: T.Depot[] = DEPOTS.map((d, i) => ({ ...base('dep-' + (i + 1)), name: d[0], city: d[1], state: d[2], lat: d[3], lng: d[4], manager: pick(FIRST) + ' ' + pick(LAST), status: 'Operational' }))
  const clients: T.Client[] = ['City retail stations', 'Independent marketer', 'Highway fuel stations', 'Bulk oil distributor', 'Airport fuel services', 'Factory energy supply'].flatMap((n, i) =>
    [1, 2, 3].map(k => ({ ...base(`cli-${i * 3 + k}`), name: `${n} ${k}`, type: (['Retail network', 'Marketer', 'Retail network', 'Marketer', 'Aviation', 'Industrial'] as const)[i] })))
  const hotspotStates = [...new Set(DESTS.map(d => d[1]))].sort(() => r() - 0.5).slice(0, 5)
  const slowStates = [...new Set(DESTS.map(d => d[1]))].sort(() => r() - 0.5).slice(0, 6)

  // ---- vehicles & drivers
  const faultProne = new Set<string>()
  const vehicles: T.Vehicle[] = []; const drivers: T.Driver[] = []
  for (let i = 0; i < P.vehicles; i++) {
    const dep = pick(depots); const k = r()
    const kind = k < 0.84 ? 'liquid' : k < 0.95 ? 'lpg' : 'cng'
    const [make, model] = pick(MAKES)
    const st = ((): T.VehicleStatus => { const x = r(); return x < 0.2 ? 'Available' : x < 0.74 ? 'On Trip' : x < 0.84 ? 'Under Maintenance' : x < 0.88 ? 'Inactive' : x < 0.94 ? 'Out of Service' : 'Suspended' })()
    const id = 'veh-' + pad(i + 1, 4)
    if (chance(0.12)) faultProne.add(id)
    const st2 = ['L', 'kg'] as const
    vehicles.push({
      ...base(id, now - 400 * DAY), fleetId: 'TNK-' + pad(i + 1, 4), plate: `${dep.state.slice(0, 2).toUpperCase()}-${int(100, 999)}-${String.fromCharCode(65 + int(0, 25))}${String.fromCharCode(65 + int(0, 25))}`,
      make, model, category: kind === 'liquid' ? 'Tanker 6x4' : kind === 'lpg' ? 'LPG bulk carrier' : 'CNG trailer',
      capacity: kind === 'liquid' ? pick([33000, 45000, 45000, 60000]) : kind === 'lpg' ? 20000 : 3500, unit: kind === 'liquid' ? st2[0] : st2[1],
      products: kind === 'liquid' ? (chance(0.25) ? ['PMS', 'AGO', 'ATK'] : ['PMS', 'AGO']) : kind === 'lpg' ? ['LPG'] : ['CNG'],
      depotId: dep.id, status: st, driverId: null, mileageKm: int(60000, 520000), kmPerLitre: +(2.1 + r() * 1.3).toFixed(2),
      gps: chance(0.88) ? 'Online' : chance(0.6) ? 'Offline' : 'Not fitted',
    })
  }
  const nd = Math.round(P.vehicles * 1.15)
  for (let i = 0; i < nd; i++) {
    const v = vehicles[i] ?? null; const x = r()
    const exp = x < 0.03 ? now - int(2, 40) * DAY : x < 0.1 ? now + int(3, 58) * DAY : now + int(70, 1000) * DAY
    const d: T.Driver = {
      ...base('drv-' + pad(i + 1, 4), now - 500 * DAY), driverNo: 'DRV-' + pad(i + 1, 4), name: `${pick(FIRST)} ${pick(LAST)}`, phone: `+234 80${int(10000000, 99999999)}`,
      licenceNo: `SMP${int(10000000, 99999999)}`, licenceClass: pick(['E', 'E', 'F']), licenceExpiry: iso(exp), depotId: v ? v.depotId : pick(depots).id,
      employment: chance(0.9) ? 'Active' : pick(['On leave', 'Suspended']), yearsExperience: int(2, 24),
    }
    drivers.push(d); if (v) v.driverId = d.id
  }
  const watchDrivers = new Set(drivers.filter(() => chance(0.06)).map(d => d.id))

  // ---- trips & deliveries
  const trips: T.Trip[] = []; const deliveries: T.Delivery[] = []
  const vById = new Map(vehicles.map(v => [v.id, v])); const dById = new Map(depots.map(d => [d.id, d]))
  const mkTrip = (v: T.Vehicle, dispatch: number, status: T.TripStatus): T.Trip => {
    const dep = dById.get(v.depotId)!; const prod = pick(v.products)
    let dest = pick(DESTS), dist = 0
    for (let t = 0; t < 12; t++) { dest = pick(DESTS); dist = haversineKm([dep.lat, dep.lng], [dest[2], dest[3]]) * 1.3; if (dist >= 70 && dist <= 950) break }
    dist = Math.max(70, Math.round(dist))
    const dur = dist / 50 * HOUR + 3 * HOUR
    const late = chance(slowStates.includes(dest[1]) ? 0.42 : 0.16)
    const actual = late ? dispatch + dur + int(1, 20) * HOUR : dispatch + dur - int(0, 2) * HOUR
    return {
      ...base('trp-tmp', dispatch), tripNo: '', vehicleId: v.id, driverId: v.driverId ?? pick(drivers).id, depotId: dep.id, clientId: pick(clients).id, product: prod,
      destCity: dest[0], destState: dest[1], destLat: dest[2], destLng: dest[3], distanceKm: dist,
      plannedQty: Math.round(v.capacity * (0.93 + r() * 0.07)), dispatchAt: iso(dispatch), expectedArrival: iso(dispatch + dur),
      actualArrival: status === 'Delivered' ? iso(actual) : null, status, delayReason: late && status === 'Delivered' ? pick(DELAY_REASONS) : '',
    }
  }
  const tradable = vehicles.filter(v => v.status !== 'Inactive')
  const nHist = Math.round(P.vehicles * P.months * 2.3)
  for (let i = 0; i < nHist; i++) {
    const v = pick(tradable); const d = now - 3 * DAY - r() * (P.months * 30 - 3) * DAY
    trips.push(mkTrip(v, d, chance(0.04) ? 'Cancelled' : 'Delivered'))
  }
  for (const v of vehicles) {
    if (v.status === 'On Trip') {
      const x = r(); const st: T.TripStatus = x < 0.6 ? 'In Transit' : x < 0.75 ? 'Delayed' : x < 0.9 ? 'Dispatched' : 'Loading'
      const t = mkTrip(v, now, st); const dur = new Date(t.expectedArrival).getTime() - now
      const start = st === 'Loading' ? now + int(1, 4) * HOUR : st === 'Delayed' ? now - dur - int(2, 14) * HOUR : st === 'Dispatched' ? now - int(0, 2) * HOUR : now - dur * (0.1 + r() * 0.8)
      t.dispatchAt = iso(start); t.expectedArrival = iso(start + dur); t.actualArrival = null
      t.delayReason = st === 'Delayed' ? pick(DELAY_REASONS) : ''; trips.push(t)
    } else if (v.status === 'Available' && chance(0.5)) {
      const t = mkTrip(v, now + int(2, 30) * HOUR, chance(0.5) ? 'Awaiting Approval' : 'Scheduled'); t.actualArrival = null; trips.push(t)
    }
  }
  trips.sort((a, b) => a.dispatchAt.localeCompare(b.dispatchAt)).forEach((t, i) => { t.id = 'trp-' + pad(i + 1, 5); t.tripNo = 'TRP-' + pad(i + 1, 6) })

  for (const t of trips) {
    if (t.status !== 'Delivered') continue
    const v = vById.get(t.vehicleId)!
    const loaded = Math.round(t.plannedQty * (0.985 + r() * 0.015)); const tol = DEFAULT_SETTINGS.shortageTolerancePct[t.product]
    let p = Math.max(0, 0.07 + gauss() * 0.09)
    if (watchDrivers.has(t.driverId) && chance(0.4)) p += 0.6 + r() * 2.2
    if (hotspotStates.includes(t.destState) && chance(0.14)) p += 0.5 + r() * 2
    if (faultProne.has(v.id) && chance(0.08)) p += 0.3 + r()
    if (chance(0.02)) p += 1 + r() * 3
    const delivered = Math.round(loaded * (1 - p / 100)); const variance = loaded - delivered; const vp = (variance / loaded) * 100; const beyond = vp > tol
    const age = (now - new Date(t.actualArrival!).getTime()) / DAY
    let cause: T.ShortageCause | null = null; let rec: T.Delivery['reconciliation'] = 'Auto-cleared'; let expl = ''
    if (beyond) {
      if (age < 7 && chance(0.7)) rec = 'Pending review'
      else { cause = wpick(CAUSES)[0]; rec = cause === 'Suspected pilferage' ? 'Under investigation' : cause === 'Unexplained' ? 'Pending review' : age > 20 ? 'Approved' : 'Explained'; expl = cause === 'Unexplained' ? '' : `Reviewer note: attributed to ${cause.toLowerCase()}.` }
    }
    deliveries.push({
      ...base('del-' + t.id.slice(4), new Date(t.actualArrival!).getTime()), deliveryNo: 'DLV-' + t.id.slice(4), tripId: t.id, vehicleId: t.vehicleId, driverId: t.driverId, depotId: t.depotId, clientId: t.clientId,
      product: t.product, destState: t.destState, route: `${dById.get(t.depotId)!.city} → ${t.destCity}`, loadedQty: loaded, deliveredQty: delivered, varianceQty: variance, variancePct: +vp.toFixed(3),
      deliveredAt: t.actualArrival!, beyondTolerance: beyond, reconciliation: rec, cause, explanation: expl,
    })
  }

  // ---- theft reports
  /** A spot on the highway between the two, from 15 points a route (15% to 85% of the way). */
  const onRoad = (from: string, to: string, f: number) => { const p = (demoRoutes as Record<string, number[]>)[`${from}>${to}`]; const i = Math.round((f - 0.15) / 0.05) * 2; return { lat: p[i], lng: p[i + 1] } }
  const theft: T.TheftReport[] = []
  const delivered = trips.filter(t => t.status === 'Delivered')
  const nTheft = Math.round(delivered.length * 0.012)
  for (let i = 0; i < nTheft; i++) {
    const t = (() => { for (let k = 0; k < 6; k++) { const c = pick(delivered); if (hotspotStates.includes(c.destState) || watchDrivers.has(c.driverId) || chance(0.3)) return c } return pick(delivered) })()
    const dep = dById.get(t.depotId)!; const ty = wpick(THEFT_TYPES)[0]; const f = 0.15 + r() * 0.7
    const qtyShare = ty === 'Armed robbery / hijack' ? 0.4 + r() * 0.6 : ty === 'Depot loss' ? 0.01 + r() * 0.04 : 0.01 + r() * 0.1
    const qty = Math.round(t.plannedQty * qtyShare); const left = new Date(t.dispatchAt).getTime(); const occurred = left + r() * Math.min(20 * HOUR, new Date(t.actualArrival!).getTime() - left)
    const age = (now - occurred) / DAY
    const status: T.TheftReport['status'] = age < 5 ? 'Reported' : age < 20 ? pick(['Under investigation', 'Under investigation', 'Reported']) : pick(['Substantiated', 'Not substantiated', 'Closed', 'Closed', 'Under investigation'])
    theft.push({
      ...base('thf-' + pad(i + 1, 4), occurred + 6 * HOUR), reportNo: 'FTR-' + pad(i + 1, 4), type: ty, vehicleId: t.vehicleId, driverId: t.driverId, tripId: t.id, depotId: t.depotId,
      product: t.product, state: ty === 'Depot loss' ? dep.state : t.destState, location: ty === 'Depot loss' ? dep.name : `Highway toward ${t.destCity}`,
      ...(ty === 'Depot loss' ? { lat: dep.lat, lng: dep.lng } : onRoad(dep.city, t.destCity, f)),
      estQty: qty, estValue: Math.round(qty * PRODUCTS[t.product].price), reportedAt: iso(occurred + 6 * HOUR), occurredAt: iso(occurred),
      sealIntact: !(ty === 'Seal tampering' || ty === 'Short delivery with broken seal' || chance(0.1)), policeReported: ty === 'Armed robbery / hijack' ? true : chance(0.35), status, reportedBy: pick(OWNERS),
    })
    if (status === 'Reported' || status === 'Under investigation') t.status = 'Under Investigation'
    // A theft on the road also shows up as a short delivery, unless the report was not upheld.
    const x = deliveries.find(x => x.tripId === t.id)
    if (x && ty !== 'Depot loss' && status !== 'Not substantiated') {
      const open = t.status === 'Under Investigation'; const got = Math.max(0, Math.min(x.deliveredQty, x.loadedQty - qty)); const lost = x.loadedQty - got
      const beyond = (lost / x.loadedQty) * 100 > DEFAULT_SETTINGS.shortageTolerancePct[x.product]
      Object.assign(x, { deliveredQty: got, varianceQty: lost, variancePct: +((lost / x.loadedQty) * 100).toFixed(3), beyondTolerance: beyond })
      if (beyond) Object.assign(x, { cause: 'Suspected pilferage', reconciliation: open ? 'Under investigation' : 'Approved', explanation: `See theft report FTR-${pad(i + 1, 4)}.` })
    }
  }

  // ---- faults
  const faults: T.Fault[] = []; let fn = 0
  for (const v of vehicles) {
    const lam = (P.months / 12) * (faultProne.has(v.id) ? 5.5 : 1.3); let n = 0; let L = Math.exp(-lam), pp = 1
    do { n++; pp *= r() } while (pp > L); n--
    for (let k = 0; k < n; k++) {
      const [sys, , descs] = wpick(FAULT_SYS) as unknown as [T.FaultSystem, number, string[]]
      const reported = now - r() * P.months * 30 * DAY
      const crit = ['Brakes', 'Steering', 'Tyres & wheels'].includes(sys) ? 0.35 : sys === 'Tanker valves & pump' ? 0.25 : 0.03
      const x = r(); const sev: T.FaultSeverity = x < crit ? 'Safety-critical' : x < crit + 0.3 ? 'Major' : 'Minor'
      const age = (now - reported) / DAY
      let status: T.Fault['status'] = age > 10 || v.status === 'On Trip' ? 'Fixed' : pick(['Reported', 'Diagnosed', 'In repair', 'Fixed', 'Fixed'])
      if (age <= 10 && v.status === 'On Trip') status = 'Fixed'
      const down = sev === 'Safety-critical' ? int(24, 120) : sev === 'Major' ? int(8, 72) : int(1, 10)
      const cost = Math.round((sev === 'Safety-critical' ? 300000 + r() * 2700000 : sev === 'Major' ? 150000 + r() * 1350000 : 15000 + r() * 105000) / 1000) * 1000
      faults.push({
        ...base('flt-' + pad(++fn, 5), reported), faultNo: 'FLT-' + pad(fn, 5), vehicleId: v.id, driverId: v.driverId, tripId: null, depotId: v.depotId, system: sys, description: pick(descs), severity: sev,
        reportedAt: iso(reported), status, grounded: sev === 'Safety-critical' && status !== 'Fixed', downtimeHours: down, repairCost: cost, fixedAt: status === 'Fixed' ? iso(reported + down * HOUR) : null,
      })
    }
  }
  const openFault = (v: T.Vehicle, sev: T.FaultSeverity, status: T.Fault['status']) => {
    const [sys, , descs] = wpick(FAULT_SYS) as unknown as [T.FaultSystem, number, string[]]
    const reported = now - (1 + r() * 44) * DAY
    faults.push({ ...base('flt-' + pad(++fn, 5), reported), faultNo: 'FLT-' + pad(fn, 5), vehicleId: v.id, driverId: v.driverId, tripId: null, depotId: v.depotId, system: sys, description: pick(descs), severity: sev, reportedAt: iso(reported), status, grounded: sev === 'Safety-critical', downtimeHours: int(12, 96), repairCost: int(80, 1800) * 1000, fixedAt: null })
  }
  for (const v of vehicles) {
    if (v.status === 'Under Maintenance') openFault(v, chance(0.3) ? 'Safety-critical' : 'Major', 'In repair')
    else if (v.status === 'Out of Service') openFault(v, 'Safety-critical', pick(['Diagnosed', 'Reported']))
    else if (v.status === 'Available' && chance(0.3)) openFault(v, pick(['Minor', 'Minor', 'Major']), pick(['Reported', 'Diagnosed']))
  }
  faults.sort((a, b) => a.reportedAt.localeCompare(b.reportedAt))
  for (const f of faults) if (f.grounded) { const v = vById.get(f.vehicleId)!; if (v.status === 'Available') v.status = 'Out of Service' }

  // ---- maintenance
  const maintenance: T.Maintenance[] = []; let mn = 0
  for (const v of vehicles) {
    const last = now - int(10, 150) * DAY; const overdue = chance(0.1); const next = overdue ? now - int(2, 40) * DAY : last + 120 * DAY
    maintenance.push({ ...base('mnt-' + pad(++mn, 5), last), workNo: 'MNT-' + pad(mn, 5), vehicleId: v.id, type: 'Preventive', description: 'Scheduled service: oil, filters, brakes and tyre check', scheduledAt: iso(last), doneAt: iso(last), provider: pick(['In-house workshop', 'Roadside Service Centre', 'Highway Service Centre']), cost: int(180, 650) * 1000, mileageKm: v.mileageKm - int(500, 9000), status: 'Completed', nextDueDate: iso(next) })
    if (v.status === 'Under Maintenance') maintenance.push({ ...base('mnt-' + pad(++mn, 5), now - 2 * DAY), workNo: 'MNT-' + pad(mn, 5), vehicleId: v.id, type: 'Corrective', description: 'Vehicle in workshop: repair in progress', scheduledAt: iso(now - 2 * DAY), doneAt: null, provider: 'In-house workshop', cost: int(200, 1800) * 1000, mileageKm: v.mileageKm, status: 'In progress', nextDueDate: iso(now + 100 * DAY) })
  }
  for (const f of faults.filter(f => f.severity !== 'Minor' && f.status === 'Fixed').slice(0, 400))
    maintenance.push({ ...base('mnt-' + pad(++mn, 5), new Date(f.reportedAt).getTime()), workNo: 'MNT-' + pad(mn, 5), vehicleId: f.vehicleId, type: 'Corrective', description: `${f.system}: ${f.description}`, scheduledAt: f.reportedAt, doneAt: f.fixedAt, provider: pick(['In-house workshop', 'Roadside Service Centre']), cost: f.repairCost, mileageKm: vById.get(f.vehicleId)!.mileageKm, status: 'Completed', nextDueDate: iso(new Date(f.reportedAt).getTime() + 180 * DAY) })

  // ---- compliance
  const compliance: T.ComplianceDoc[] = []; let cn = 0
  const doc = (type: string, et: T.ComplianceDoc['entityType'], id: string, label: string, exp: number, owner: string) =>
    compliance.push({ ...base('cmp-' + pad(++cn, 5)), docNo: 'DOC-' + pad(cn, 5), type, entityType: et, entityId: id, entityLabel: label, issuedAt: iso(exp - 365 * DAY), expiresAt: iso(exp), owner })
  for (const v of vehicles) for (const type of ['Vehicle registration', 'Insurance', 'Roadworthiness certificate']) {
    const x = r(); doc(type, 'Vehicle', v.id, `${v.fleetId} (${v.plate})`, x < 0.05 ? now - int(1, 60) * DAY : x < 0.14 ? now + int(2, 30) * DAY : now + int(35, 360) * DAY, type === 'Insurance' ? 'Finance' : 'Fleet')
  }
  for (const d of drivers) doc("Driver's licence", 'Driver', d.id, d.name, new Date(d.licenceExpiry).getTime(), 'HR')
  for (const d of depots) { doc('Environmental permit', 'Depot', d.id, d.name, now + int(-10, 300) * DAY, 'HSSE'); doc('Fire safety certificate', 'Depot', d.id, d.name, now + int(10, 330) * DAY, 'HSSE') }

  // ---- incidents
  const incidents: T.Incident[] = []; const nInc = Math.round(P.vehicles * P.months * 0.2)
  for (let i = 0; i < nInc; i++) {
    const v = pick(vehicles); const cat = pick(INC_CATS); const occ = now - r() * P.months * 30 * DAY; const age = (now - occ) / DAY
    const sx = r(); const sev: T.Severity = sx < 0.5 ? 'Low' : sx < 0.8 ? 'Medium' : sx < 0.95 ? 'High' : 'Critical'
    const st: T.Incident['status'] = age > 45 ? pick(['Closed', 'Closed', 'Resolved']) : age > 14 ? pick(['Resolved', 'Under Investigation', 'Action Required', 'Closed']) : pick(['Reported', 'Under Review', 'Under Investigation'])
    incidents.push({ ...base('inc-' + pad(i + 1, 4), occ), incidentNo: `INC-${new Date(occ).getFullYear()}-${pad(i + 1, 4)}`, title: `${cat} involving ${v.fleetId}`, category: cat, severity: sev, occurredAt: iso(occ), vehicleId: v.id, driverId: v.driverId, depotId: v.depotId, state: dById.get(v.depotId)!.state, status: st, rootCause: ['Closed', 'Resolved'].includes(st) ? pick(['Mechanical wear', 'Driver fatigue', 'Poor road condition', 'Inadequate pre-trip inspection', 'Third-party action']) : '', financialImpact: sev === 'Low' ? int(0, 80) * 1000 : sev === 'Medium' ? int(80, 500) * 1000 : int(500, 6000) * 1000 })
  }
  incidents.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))

  // ---- risks
  const RK: [string, string, string, number, number, T.Risk['controlEffectiveness'], number, number, string][] = [
    ['In-transit fuel theft and pilferage', 'Security risk', 'Operations', 5, 4, 'Partially effective', 4, 4, 'Seal every compartment at loading and check the seals again before discharge.'],
    ['Delivery shortages beyond tolerance', 'Operational risk', 'Operations', 4, 3, 'Partially effective', 3, 3, 'Measure every load at both ends and review anything above the limit.'],
    ['Brake or tyre failure on loaded tanker', 'Fleet risk', 'Fleet', 3, 5, 'Largely effective', 2, 5, 'Check brakes and tyres before each trip. A serious brake fault keeps the truck in the yard.'],
    ['Tanker fire or explosion during loading or discharge', 'HSSE risk', 'HSSE', 2, 5, 'Largely effective', 2, 5, 'Earth the truck before loading, keep ignition sources away and test the extinguishers every month.'],
    ['Armed robbery or hijack on high-risk corridors', 'Security risk', 'Operations', 4, 5, 'Partially effective', 3, 5, 'Avoid night driving on these roads and ask drivers to call in at each agreed stop.'],
    ['Vehicles dispatched with expired documents', 'Compliance risk', 'Dispatch', 3, 4, 'Partially effective', 2, 3, 'Trips cannot be approved while a required paper has expired.'],
    ['Overdue preventive maintenance', 'Fleet risk', 'Maintenance', 4, 3, 'Partially effective', 3, 3, 'Book each service two weeks before it is due.'],
    ['Driver fatigue on long-haul routes', 'Driver-related risk', 'HR', 4, 4, 'Ineffective', 4, 4, 'Plan rest stops on trips longer than eight hours and add a second driver for the longest ones.'],
    ['Product spillage and environmental contamination', 'Environmental risk', 'HSSE', 3, 4, 'Largely effective', 2, 4, 'Carry a spill kit on every truck and train drivers to use it.'],
    ['GPS tracker outage or tampering', 'Technology and cybersecurity risk', 'Operations', 3, 3, 'Partially effective', 3, 2, 'Call the driver when a tracker goes quiet and inspect the unit at the next depot stop.'],
    ['Delayed deliveries damaging client relationships', 'Reputational risk', 'Dispatch', 4, 3, 'Partially effective', 3, 3, 'Tell the customer as soon as a trip is running late and record the reason.'],
    ['Spreadsheet-based reporting errors', 'Technology and cybersecurity risk', 'Operations', 4, 3, 'Ineffective', 4, 3, 'Enter records in the app as the work happens, so nobody retypes them later.'],
    ['Fuel price volatility affecting haulage margins', 'Financial risk', 'Finance', 4, 3, 'Partially effective', 4, 3, 'Review haulage rates whenever the diesel price changes.'],
    ['Single-supplier dependence for spare parts', 'Supply-chain risk', 'Maintenance', 3, 3, 'Partially effective', 2, 3, 'Find a second supplier for brake parts, tyres and filters.'],
    ['Unlicensed or expired-licence drivers on duty', 'Compliance risk', 'HR', 2, 4, 'Largely effective', 1, 4, 'Check every licence at the start of the month and stop assigning drivers whose licence has expired.'],
    ['Depot loading bay overfill or meter calibration error', 'Operational risk', 'Depot management', 3, 4, 'Partially effective', 2, 3, 'Calibrate the loading meters every six months and fit an overfill cut-off.'],
    ['Road traffic accident involving third parties', 'Transportation risk', 'HSSE', 3, 5, 'Partially effective', 3, 4, 'Limit speed on trucks carrying a load and review every crash with the driver.'],
    ['Insider collusion in loading or discharge', 'Security risk', 'Operations', 4, 5, 'Ineffective', 4, 5, 'Rotate loading staff and have a second person witness the measurements.'],
    ['Insurance lapse on fleet vehicles', 'Financial risk', 'Finance', 2, 4, 'Largely effective', 1, 4, 'Start each insurance renewal 30 days before the policy ends.'],
    ['Emergency response readiness gaps at depots', 'HSSE risk', 'HSSE', 2, 5, 'Partially effective', 2, 4, 'Run an emergency drill at each depot every three months.'],
  ]
  const risks: T.Risk[] = RK.map((x, i) => {
    const inh = x[3] * x[4], res = x[6] * x[7]
    return { ...base('rsk-' + pad(i + 1, 3), now - int(30, 300) * DAY), riskNo: 'RSK-' + pad(i + 1, 3), title: x[0], category: x[1], department: x[2], owner: x[2] + ' lead', likelihood: x[3], impact: x[4], inherent: inh, controlEffectiveness: x[5], residualL: x[6], residualI: x[7], residual: res, level: riskLevel(res), mitigation: x[8], reviewDate: iso(now + int(-20, 120) * DAY), status: chance(0.7) ? 'Mitigating' : 'Open' }
  })

  // ---- actions
  const actions: T.Action[] = []; let an = 0
  const addAction = (desc: string, st: T.Action['sourceType'], ref: string, dept: string, pr: T.Action['priority'], at: number) => {
    const due = at + int(7, 40) * DAY; const x = r()
    const status: T.Action['status'] = (now - at) / DAY > 30 ? pick(['Closed', 'Closed', 'Verified', 'Closed', 'In Progress']) : pick(['Assigned', 'In Progress', 'In Progress', 'Submitted for Review', 'Identified'])
    actions.push({ ...base('act-' + pad(++an, 4), at), actionNo: 'CAP-' + pad(an, 4), description: desc, sourceType: st, sourceRef: ref, owner: dept + ' lead', department: dept, priority: pr, assignedAt: iso(at), dueDate: iso(due), progress: status === 'Closed' || status === 'Verified' ? 100 : status === 'Submitted for Review' ? 90 : status === 'In Progress' ? int(15, 80) : x < 0.5 ? 0 : 10, status })
  }
  for (const t of theft) if (t.status !== 'Not substantiated') addAction(`Review seal and discharge controls after ${t.type.toLowerCase()} (${t.reportNo})`, 'Theft report', t.reportNo, 'Operations', t.type.startsWith('Armed') ? 'Critical' : 'High', new Date(t.reportedAt).getTime() + DAY)
  for (const i of incidents.filter(i => i.severity === 'High' || i.severity === 'Critical')) addAction(`Implement preventive actions from ${i.incidentNo}`, 'Incident', i.incidentNo, pick(['HSSE', 'Fleet', 'Operations']), i.severity === 'Critical' ? 'Critical' : 'High', new Date(i.occurredAt).getTime() + 2 * DAY)
  for (const f of faults.filter(f => f.severity === 'Safety-critical').slice(-25)) addAction(`Verify repair and re-inspect after ${f.system.toLowerCase()} fault ${f.faultNo}`, 'Fault', f.faultNo, 'Maintenance', 'High', new Date(f.reportedAt).getTime() + DAY)
  for (const d of deliveries.filter(d => d.reconciliation === 'Under investigation').slice(-15)) addAction(`Investigate shortage on ${d.deliveryNo} (${d.route})`, 'Shortage', d.deliveryNo, 'Operations', 'High', new Date(d.deliveredAt).getTime() + DAY)
  for (const k of risks.filter(k => k.level === 'High' || k.level === 'Critical')) addAction(`Complete mitigation plan for ${k.riskNo}: ${k.title}`, 'Risk', k.riskNo, k.department, k.level === 'Critical' ? 'Critical' : 'High', now - int(10, 90) * DAY)

  // Dispatch and operations have two each, because a trip needs a second person to approve it.
  const people: [T.RoleKey, string, string][] = [['superadmin', 'Ngozi Adeleke', 'IT'], ['executive', 'Ibrahim Danladi', 'Executive'], ['risk', 'Funke Olatunji', 'Operations'], ['fleet', 'Emeka Nwosu', 'Fleet'], ['dispatch', 'Amina Yusuf', 'Dispatch'], ['dispatch', 'Tunde Bakare', 'Dispatch'], ['ops', 'Grace Effiong', 'Operations'], ['ops', 'Sani Garba', 'Operations'],
    ['hsse', 'Chidi Okeke', 'HSSE'], ['maintenance', 'Musa Abubakar', 'Maintenance'], ['finance', 'Yetunde Afolabi', 'Finance'], ['hr', 'Blessing Udoh', 'HR'], ['staff', 'Peter Ojo', 'Operations']]
  const users: T.AppUser[] = people.map(([role, name, department], i) => ({ ...base('usr-' + (i + 1)), name, email: `${name.toLowerCase().replace(' ', '.')}@demo.invalid`, role, department, status: 'Active' as const }))
  const desk = users.filter(u => u.role === 'dispatch')
  trips.filter(t => t.status === 'Awaiting Approval' || t.status === 'Scheduled').forEach((t, i) => { const u = desk[i % 2]; t.requestedBy = u.name; t.preparedBy = [u.id] })
  const audit: T.AuditLog[] = [{ ...base('aud-0'), actor: 'system', action: 'SEED', entity: 'database', entityId: '-', detail: `Loaded the demo records: ${P.label}` }]
  return { depots, clients, vehicles, drivers, trips, deliveries, faults, theft, incidents, risks, actions, compliance, maintenance, users, audit }
}
export { DEPTS }
