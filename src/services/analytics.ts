import type { Data } from '@/data/DataContext'
import { PRODUCTS } from '@/config/settings'
import { currentDocs, deliveryStats, isOpenTheft, isPending, overdueServices, priceAt, rateRange, theftValue, vehicleHoursPct } from '@/domain/metrics'
import type { Delivery } from '@/domain/types'
import { DAY, HOUR, fmtDay, groupBy, lagosDay, monthLabel, pct, sum } from '@/lib/util'

export interface Filter { days: number; depotId: string }
export interface Bucket { label: string; from: number; to: number; part: boolean }
/** Records saved a moment ago must not fall off the end of the chart. */
const END = 60_000

/** Chart periods that together cover the whole selected window: 7-day blocks up to 90 days, Lagos calendar months beyond that. */
export function buckets(days: number, now: number): Bucket[] {
  const since = now - days * DAY, out: Bucket[] = []
  if (days <= 90) for (let to = now; to > since; to -= 7 * DAY) { const from = Math.max(since, to - 7 * DAY), part = to - from < 7 * DAY; out.unshift({ from, to, part, label: fmtDay(from) + (part ? '*' : '') }) }
  else {
    const [y, m] = lagosDay(since).split('-').map(Number)
    for (let i = 0; ; i++) {
      const start = Date.UTC(y, m - 1 + i, 1) - HOUR, next = Date.UTC(y, m + i, 1) - HOUR; if (start > now) break
      const part = start < since || next > now; out.push({ from: Math.max(start, since), to: Math.min(next, now), part, label: monthLabel(lagosDay(start + DAY).slice(0, 7)) + (part ? '*' : '') })
    }
  }
  out[out.length - 1].to = now + END; return out
}
export const chartNote = (days: number) => (days <= 90 ? 'Each point is 7 days from the date shown. * marks a shorter first period.' : 'Each point is a calendar month. * marks a month only partly in this period.')

export function scope(d: Data, f: Filter) {
  const since = d.now - f.days * DAY; const dep = <X extends { depotId: string }>(a: X[]) => (f.depotId === 'all' ? a : a.filter(x => x.depotId === f.depotId))
  const vehicles = dep(d.vehicles); const vset = new Set(vehicles.map(v => v.id)); const within = (s?: string | null) => { const t = s ? new Date(s).getTime() : NaN; return t >= since && t <= d.now + END }
  const maintenance = d.maintenance.filter(m => vset.has(m.vehicleId))
  return {
    since, vehicles, vset, trips: dep(d.trips), maintenance, done: maintenance.filter(m => within(m.doneAt)), allIncidents: dep(d.incidents), allFaults: dep(d.faults),
    deliveries: dep(d.deliveries).filter(x => within(x.deliveredAt)), faults: dep(d.faults).filter(x => within(x.reportedAt)), theft: dep(d.theft).filter(x => within(x.occurredAt)), incidents: dep(d.incidents).filter(x => within(x.occurredAt)),
  }
}
/** Which depot a document belongs to, through its vehicle, driver or depot. */
export function docDepot(d: Data) {
  const m = new Map<string, string>([...d.vehicles.map(v => [v.id, v.depotId] as const), ...d.drivers.map(x => [x.id, x.depotId] as const), ...d.depots.map(p => [p.id, p.id] as const)])
  return (entityId: string) => m.get(entityId)
}

export function buildDashboard(d: Data, f: Filter) {
  const s = scope(d, f); const now = d.now; const prices = d.settings.prices; const trips = new Map(d.trips.map(t => [t.id, t]))
  const fleet = s.vehicles; const by = (st: string) => fleet.filter(v => v.status === st).length; const stats = (rows: Delivery[]) => deliveryStats(rows, trips, prices); const dl = stats(s.deliveries)
  const openFaults = s.allFaults.filter(x => x.status !== 'Fixed'); const at = docDepot(d)
  const docs = currentDocs(d).filter(c => f.depotId === 'all' || at(c.entityId) === f.depotId); const openInc = s.allIncidents.filter(i => !['Resolved', 'Closed'].includes(i.status))
  const kpi = {
    fleet: fleet.length, available: by('Available'), onTrip: by('On Trip'), maintenance: by('Under Maintenance'), offline: by('Inactive') + by('Out of Service') + by('Suspended'),
    inProgress: s.trips.filter(t => ['Loading', 'Dispatched', 'In Transit'].includes(t.status)).length, delayedNow: s.trips.filter(t => t.status === 'Delayed').length,
    deliveries: dl.n, onTimeRate: dl.onTimeRate, onTripShare: pct(by('On Trip'), by('Available') + by('On Trip')), vehicleHours: vehicleHoursPct(fleet, s.trips, s.since, now),
    shortages: dl.short.length, shortageRate: dl.shortRate, shortageValue: dl.shortValue, normalValue: dl.normalValue, overs: dl.over.length, overValue: dl.overValue, pendingRecon: dl.pending,
    openIncidents: openInc.length, criticalRisks: d.risks.filter(r => r.level === 'Critical' && r.status !== 'Closed').length, overdueActions: d.actions.filter(a => !['Verified', 'Closed'].includes(a.status) && new Date(a.dueDate).getTime() < now).length,
    openFaults: openFaults.length, groundedVeh: new Set(openFaults.filter(x => x.grounded).map(x => x.vehicleId)).size, faultsInPeriod: s.faults.length,
    theftReports: s.theft.length, theftValue: theftValue(s.theft), theftOpen: s.theft.filter(isOpenTheft).length, theftDismissed: s.theft.filter(t => t.status === 'Not substantiated').length, theftSubstantiated: s.theft.filter(t => t.status === 'Substantiated').length,
    overdueService: overdueServices({ maintenance: s.maintenance, vehicles: fleet }, now).length, expiredDocs: docs.filter(c => new Date(c.expiresAt).getTime() < now).length,
  }
  const m = (n: number) => +(n / 1e6).toFixed(2); const round = (n: number | null) => (n == null ? null : +n.toFixed(1))
  const series = buckets(f.days, now).map(b => {
    const inB = <X,>(rows: X[], k: (x: X) => string) => rows.filter(x => { const t = new Date(k(x)).getTime(); return t >= b.from && t < b.to })
    const x = stats(inB(s.deliveries, r => r.deliveredAt)), fl = inB(s.faults, r => r.reportedAt), th = inB(s.theft, r => r.occurredAt), cost = sum(inB(s.done, r => r.doneAt!).map(r => r.cost))
    return {
      label: b.label, from: lagosDay(b.from), to: lagosDay(Math.min(b.to, now)), part: b.part, deliveries: x.n, onTimePct: round(x.onTimeRate), shortages: x.short.length, shortageRate: round(x.shortRate), shortageNaira: Math.round(x.shortValue), shortageValue: m(x.shortValue),
      faults: fl.length, criticalFaults: fl.filter(r => r.severity === 'Safety-critical').length, theft: th.length, theftNaira: theftValue(th), theftValue: m(theftValue(th)), incidents: inB(s.incidents, r => r.occurredAt).length, maintNaira: cost, maintCost: m(cost),
    }
  })
  const count = <X,>(a: X[], k: (x: X) => string) => [...groupBy(a, k)].map(([name, v]) => ({ name, value: v.length })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
  return {
    kpi, series, s, docs, faultsBySystem: count(s.faults, x => x.system), theftByState: count(s.theft, x => x.state), theftByType: count(s.theft, x => x.type),
    riskLevels: ['Critical', 'High', 'Medium', 'Low'].map(l => ({ name: l, value: d.risks.filter(r => r.level === l && r.status !== 'Closed').length })),
    byDepot: [...groupBy(s.deliveries, x => x.depotId)].map(([id, v]) => { const x = stats(v); return { id, name: d.lookup.depot(id), deliveries: x.n, onTimePct: x.onTimeRate } }).sort((a, b) => b.deliveries - a.deliveries),
  }
}

/** Routes, products, causes and drivers behind the shortages. These are statistical flags for review, not findings of wrongdoing. */
export function buildLoss(d: Data, f: Filter) {
  const s = scope(d, f); const dels = s.deliveries; const isShort = (x: Delivery) => x.beyondTolerance && x.varianceQty > 0; const value = (x: Delivery) => x.varianceQty * priceAt(x.product, x.deliveredAt, d.settings.prices)
  const row = (name: string, v: Delivery[]) => { const k = v.filter(isShort); const [low, high] = rateRange(k.length, v.length); return { name, n: v.length, k: k.length, rate: pct(k.length, v.length), low, high, value: sum(k.map(value)) } }
  const base = pct(dels.filter(isShort).length, dels.length)
  // Some destinations run short more often whoever is driving, so a driver is compared with other drivers on the same destinations.
  const state = new Map([...groupBy(dels, x => x.destState)].map(([k, v]) => [k, { n: v.length, k: v.filter(isShort).length }]))
  const drivers = [...groupBy(dels, x => x.driverId)].filter(([, v]) => v.length >= d.settings.minDeliveriesForWatchlist).map(([id, v]) => {
    const own = groupBy(v, x => x.destState)
    const expected = sum(v.map(x => { const a = state.get(x.destState)!, o = own.get(x.destState)!; const n = a.n - o.length; return n >= 20 ? (a.k - o.filter(isShort).length) / n : base / 100 }))
    return { ...row(d.lookup.driver(id), v), id, expected }
  }).filter(r => r.k >= 3 && r.low > (r.expected / r.n) * 100).sort((a, b) => b.low - a.low)
  const linked = s.theft.filter(t => t.type !== 'Depot loss' && t.status !== 'Not substantiated' && t.tripId).map(t => ({ t, x: d.deliveries.find(x => x.tripId === t.tripId) })).filter((r): r is { t: typeof r.t; x: Delivery } => !!r.x)
  const product = [...groupBy(dels, x => x.product)].map(([name, v]) => ({ ...row(name, v), unit: PRODUCTS[name as keyof typeof PRODUCTS].unit, shortQty: sum(v.filter(isShort).map(x => x.varianceQty)), normalQty: sum(v.filter(x => !x.beyondTolerance && x.varianceQty > 0).map(x => x.varianceQty)), overQty: sum(v.filter(x => x.varianceQty < 0).map(x => -x.varianceQty)) }))
  return {
    s, dels, base, drivers, product, routes: [...groupBy(dels, x => x.route)].map(([name, v]) => row(name, v)).filter(r => r.n >= 10 && r.k >= 2).sort((a, b) => b.low - a.low).slice(0, 10),
    causes: [...groupBy(dels.filter(x => x.cause), x => x.cause!)].map(([name, v]) => ({ name, value: v.length })).sort((a, b) => b.value - a.value),
    flagged: dels.filter(x => x.beyondTolerance).sort((a, b) => Math.abs(b.variancePct) - Math.abs(a.variancePct)), waiting: dels.filter(x => isPending(x) && x.beyondTolerance).sort((a, b) => Math.abs(b.variancePct) - Math.abs(a.variancePct)),
    linked: linked.length, mismatched: linked.filter(r => Math.max(0, r.x.varianceQty) < r.t.estQty / 2),
  }
}
