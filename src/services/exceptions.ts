import type { Data } from '@/data/DataContext'
import type { Severity } from '@/domain/types'
import { dispatchBlockers } from '@/domain/eligibility'
import { currentDocs, isOpenTheft, overdueServices, repeatFaults } from '@/domain/metrics'
import { docDepot } from '@/services/analytics'
import { DAY, groupBy } from '@/lib/util'

export interface Alert { id: string; type: string; severity: Severity; title: string; detail: string; link: string; action: string; /** Missing when the alert is not tied to one depot. */ depotId?: string }
const ORDER: Record<Severity, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 }

/** Rule-based exception engine (no predictive/AI claims). Derived live from data; persisted alert workflow is scheduled for Phase 6. */
export function buildAlerts(d: Data): Alert[] {
  const out: Alert[] = []; const now = d.now
  const veh = new Map(d.vehicles.map(v => [v.id, v])); const drv = new Map(d.drivers.map(x => [x.id, x]))
  const at = docDepot(d)
  // 1. vehicle documents and depot permits, expired or expiring soon. Driver licences are handled below.
  const exp = currentDocs(d).filter(c => c.entityType !== 'Driver')
  for (const c of exp) { const t = new Date(c.expiresAt).getTime()
    if (t < now) out.push({ id: 'doc-' + c.id, type: 'Expired document', severity: 'Critical', title: `${c.type} expired: ${c.entityLabel}`, detail: `Expired ${Math.round((now - t) / DAY)} days ago.`, link: '/compliance', depotId: at(c.entityId), action: c.entityType === 'Depot' ? 'Renew the permit and confirm the depot may keep operating.' : 'Renew the document and hold the vehicle from dispatch until valid.' })
    else if (t - now < 30 * DAY) out.push({ id: 'docx-' + c.id, type: 'Document expiring', severity: 'Medium', title: `${c.type} expires in ${Math.round((t - now) / DAY)} days: ${c.entityLabel}`, detail: '', link: '/compliance', depotId: at(c.entityId), action: 'Start renewal.' }) }
  // 2. driver licences
  for (const x of d.drivers.filter(x => x.employment === 'Active')) { const t = new Date(x.licenceExpiry).getTime()
    if (t < now) out.push({ id: 'lic-' + x.id, type: 'Licence expired', severity: 'Critical', title: `${x.name}: licence expired`, detail: x.driverNo, link: '/drivers', depotId: x.depotId, action: 'Stand the driver down from trips until renewed.' })
    else if (t - now < d.settings.licenceWarnDays * DAY) out.push({ id: 'licx-' + x.id, type: 'Licence expiring', severity: 'Medium', title: `${x.name}: licence expires in ${Math.round((t - now) / DAY)} days`, detail: x.driverNo, link: '/drivers', depotId: x.depotId, action: 'Notify HR to arrange renewal.' }) }
  // 3. overdue preventive maintenance
  for (const { vehicle: v, dueAt } of overdueServices(d, now)) out.push({ id: 'pm-' + v.id + dueAt.slice(0, 10), depotId: v.depotId, type: 'PM overdue', severity: 'High', title: `Preventive maintenance overdue: ${v.fleetId}`, detail: `Was due ${Math.round((now - new Date(dueAt).getTime()) / DAY)} days ago.`, link: '/maintenance', action: 'Schedule service before the next dispatch.' })
  // 4. open safety-critical faults and repeat faults
  for (const f of d.faults.filter(f => f.grounded)) out.push({ id: 'flt-' + f.id, depotId: f.depotId, type: 'Safety-critical fault', severity: 'Critical', title: `${d.lookup.vehicle(f.vehicleId)}: ${f.system} (${f.description})`, detail: `Reported ${Math.round((now - new Date(f.reportedAt).getTime()) / DAY)} days ago; status ${f.status}.`, link: '/faults', action: 'Keep vehicle grounded; verify repair and re-inspect before release.' })
  for (const { id: vid, n } of repeatFaults(d.faults, now)) out.push({ id: 'rep-' + vid, depotId: veh.get(vid)?.depotId, type: 'Repeat faults', severity: 'High', title: `${d.lookup.vehicle(vid)}: ${n} faults in 90 days`, detail: 'Repeat failures suggest an underlying cause or workshop quality issue.', link: '/faults', action: 'Commission a root-cause review; consider major overhaul or retirement.' })
  // 5. trips
  for (const t of d.trips.filter(t => t.status === 'Delayed')) out.push({ id: 'dly-' + t.id, depotId: t.depotId, type: 'Trip delayed', severity: 'Medium', title: `${t.tripNo} to ${t.destCity} is past expected arrival`, detail: t.delayReason || 'No reason recorded.', link: '/trips', action: 'Contact driver; record delay reason.' })
  for (const t of d.trips.filter(t => t.status === 'Awaiting Approval' || t.status === 'Scheduled')) { const v = veh.get(t.vehicleId); if (!v) continue
    const b = dispatchBlockers({ vehicle: v, driver: drv.get(t.driverId), docs: d.compliance, faults: d.faults, trips: d.trips, maintenance: d.maintenance, now, trip: t })
    if (b.length) out.push({ id: 'blk-' + t.id, depotId: t.depotId, type: 'Dispatch blocked', severity: 'High', title: `${t.tripNo} cannot be dispatched (${v.fleetId})`, detail: b.join('; '), link: '/dispatch', action: 'Resolve blockers or reassign the trip.' }) }
  // 6. shortages & theft
  const pend = d.deliveries.filter(x => x.reconciliation === 'Under investigation')
  for (const x of pend) out.push({ id: 'sht-' + x.id, depotId: x.depotId, type: 'Shortage under investigation', severity: 'High', title: `${x.deliveryNo}: ${Math.abs(x.variancePct).toFixed(2)}% ${x.varianceQty < 0 ? 'over' : 'short'} on ${x.route}`, detail: `${x.varianceQty.toLocaleString()} ${x.product === 'LPG' || x.product === 'CNG' ? 'kg' : 'L'} variance.`, link: '/loss', action: 'Complete investigation and document the outcome.' })
  const unrec = d.deliveries.filter(x => x.reconciliation === 'Pending review' && Math.abs(x.variancePct) > 1.5)
  for (const [dep, rows] of groupBy(unrec, x => x.depotId)) out.push({ id: 'unrec-' + dep, depotId: dep, type: 'Reconciliation backlog', severity: 'Medium', title: `${rows.length} large ${rows.length === 1 ? 'variance' : 'variances'} (over 1.5%) from ${d.lookup.depot(dep)} awaiting review`, detail: '', link: '/deliveries', action: 'Assign reviewers and clear within the agreed turnaround.' })
  for (const t of d.theft.filter(isOpenTheft)) out.push({ id: 'thf-' + t.id, depotId: t.depotId, type: 'Fuel theft report open', severity: t.type === 'Armed robbery / hijack' ? 'Critical' : 'High', title: `${t.reportNo}: ${t.type} (${t.state})`, detail: `Est. ${t.estQty.toLocaleString()} units; seal ${t.sealIntact ? 'intact' : 'broken'}.`, link: '/theft', action: 'Secure evidence (seal, loading ticket, GPS trail) and complete investigation.' })
  // 7. actions and risks
  const ov = d.actions.filter(a => !['Verified', 'Closed'].includes(a.status) && new Date(a.dueDate).getTime() < now)
  for (const a of ov.filter(a => a.priority === 'Critical' || a.priority === 'High')) out.push({ id: 'act-' + a.id, type: 'Action overdue', severity: a.priority === 'Critical' ? 'Critical' : 'High', title: `${a.actionNo} overdue by ${Math.round((now - new Date(a.dueDate).getTime()) / DAY)} days`, detail: a.description, link: '/actions', action: `Escalate to ${a.owner}.` })
  for (const r of d.risks.filter(r => r.status !== 'Closed' && new Date(r.reviewDate).getTime() < now)) out.push({ id: 'rv-' + r.id, type: 'Risk review overdue', severity: 'Low', title: `${r.riskNo} review overdue: ${r.title}`, detail: '', link: '/risks', action: 'Reassess likelihood, impact and control effectiveness.' })
  return out.sort((a, b) => ORDER[a.severity] - ORDER[b.severity])
}

/** Most urgent first: people and product in danger, then vehicles that must not move, then paperwork. */
const RANK: [string, string][] = [['Fuel theft report open', 'Open fuel theft reports'], ['Safety-critical fault', 'Vehicles with a safety-critical fault'], ['Dispatch blocked', 'Trips that cannot be dispatched'], ['Licence expired', 'Drivers with an expired licence'], ['Expired document', 'Expired vehicle and depot documents'],
  ['Shortage under investigation', 'Shortages under investigation'], ['Action overdue', 'Overdue corrective actions'], ['PM overdue', 'Overdue preventive maintenance'], ['Repeat faults', 'Vehicles with repeat faults']]
export function groupAlerts(alerts: Alert[]) {
  const m = new Map<string, Alert[]>(); for (const a of alerts) m.set(a.type, [...(m.get(a.type) ?? []), a])
  const pos = (t: string) => { const i = RANK.findIndex(r => r[0] === t); return i < 0 ? 99 : i }
  return [...m].map(([type, list]) => ({ type, n: list.length, severity: list[0].severity, first: list[0].title, label: RANK[pos(type)]?.[1] ?? type })).sort((a, b) => pos(a.type) - pos(b.type))
}
