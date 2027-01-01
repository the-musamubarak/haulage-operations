import { useMemo, useState } from 'react'
import { Printer, Download } from 'lucide-react'
import { Button, Card, CardHeader, PageHeader, Select, useToast } from '@/components/ui'
import { Logo } from '@/components/Logo'
import { useData } from '@/data/DataContext'
import { buildDashboard, buildLoss } from '@/services/analytics'
import { buildAlerts, groupAlerts } from '@/services/exceptions'
import { PRODUCTS } from '@/config/settings'
import { priceAt } from '@/domain/metrics'
import { Definitions } from '@/components/Definitions'
import { download, fmtDate, fmtNaira, fmtNum, fmtPct, lagosDay, toCSV } from '@/lib/util'

export default function Reports() {
  const d = useData(); const toast = useToast(); const [days, setDays] = useState(90); const [depotId, setDepot] = useState('all')
  const m = useMemo(() => buildDashboard(d, { days, depotId }), [d, days, depotId]); const L = useMemo(() => buildLoss(d, { days, depotId }), [d, days, depotId]); const alerts = useMemo(() => buildAlerts(d).filter(a => depotId === 'all' || a.depotId === depotId), [d, depotId]); const k = m.kpi
  const depot = depotId === 'all' ? 'All depots' : d.lookup.depot(depotId)
  const csv = (name: string, rows: Record<string, unknown>[]) => { if (!rows.length) return toast('err', 'Nothing to export for this period and depot'); const file = `${name}-${slug}-${days}d-${lagosDay(d.now)}.csv`; download(file, toCSV(rows)); toast('ok', `${file}: ${rows.length} rows (sample data)`) }; const slug = depot.toLowerCase().replace(/\W+/g, '-')
  const lines: [string, string][] = [['Fleet size', fmtNum(k.fleet)], ['Available / on trip / in maintenance, now', `${k.available} / ${k.onTrip} / ${k.maintenance}`], ['Vehicle hours used in period', fmtPct(k.vehicleHours)], ['Deliveries completed', fmtNum(k.deliveries)], ['On-time delivery rate', fmtPct(k.onTimeRate)], ['Open vehicle faults, now', String(k.openFaults)], ['Grounded vehicles, now', String(k.groundedVeh)], ['Service overdue, now', String(k.overdueService)], ['Expired documents, now', String(k.expiredDocs)],
    ['Shortages beyond tolerance', `${k.shortages} (${fmtPct(k.shortageRate)})`], ['Shortage value', fmtNaira(k.shortageValue)], ['Normal variance, within tolerance', fmtNaira(k.normalValue)], ['Over-deliveries beyond tolerance', String(k.overs)], ['Fuel theft reports', `${k.theftReports} (${k.theftOpen} open)`], ['Estimated theft value, not to be added to shortages', fmtNaira(k.theftValue)], ['Open incidents, now', String(k.openIncidents)], ['Critical risks, company-wide', String(k.criticalRisks)], ['Overdue corrective actions, company-wide', String(k.overdueActions)]]
  return <div>
    <PageHeader crumbs={['Intelligence']} title="Reports and analytics" desc="Printable management summary and CSV extracts for the selected period and depot."
      actions={<><Select value={days} onChange={e => setDays(+e.target.value)} aria-label="Period"><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={180}>Last 6 months</option><option value={365}>Last 12 months</option></Select>
        <Select value={depotId} onChange={e => setDepot(e.target.value)} aria-label="Depot"><option value="all">All depots</option>{d.depots.map(x => <option key={x.id} value={x.id}>{x.city}</option>)}</Select><Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>Print or save as PDF</Button></>} />
    <Card className="mb-4 no-print"><CardHeader title="CSV extracts" /><div className="px-4 pb-4 flex flex-wrap gap-2">
      <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => csv('shortages', L.flagged.map(x => ({ Delivery: x.deliveryNo, 'Delivered on': x.deliveredAt, Depot: d.lookup.depot(x.depotId), Route: x.route, Vehicle: d.lookup.vehicle(x.vehicleId), Product: x.product, Unit: PRODUCTS[x.product].unit, Loaded: x.loadedQty, Delivered: x.deliveredQty, Variance: x.varianceQty, 'Variance %': x.variancePct, 'Value (NGN)': Math.round(x.varianceQty * priceAt(x.product, x.deliveredAt, d.settings.prices)), Reconciliation: x.reconciliation, Cause: x.cause })))}>Variances beyond tolerance</Button>
      <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => csv('fuel-theft-reports', m.s.theft.map(t => ({ Report: t.reportNo, Occurred: t.occurredAt, Type: t.type, Vehicle: d.lookup.vehicle(t.vehicleId), Depot: d.lookup.depot(t.depotId), State: t.state, Product: t.product, Unit: PRODUCTS[t.product].unit, 'Est. quantity': t.estQty, 'Est. value (NGN)': t.estValue, Seal: t.sealIntact ? 'Intact' : 'Broken', 'Reported to police': t.policeReported, Status: t.status })))}>Fuel theft reports</Button>
      <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => csv('vehicle-faults', m.s.faults.map(f => ({ Fault: f.faultNo, Reported: f.reportedAt, Vehicle: d.lookup.vehicle(f.vehicleId), Depot: d.lookup.depot(f.depotId), System: f.system, Description: f.description, Severity: f.severity, Status: f.status, 'Downtime (h)': f.downtimeHours, 'Repair cost (NGN)': f.repairCost })))}>Vehicle faults</Button>
      <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => csv('alerts', alerts.map(a => ({ Severity: a.severity, Type: a.type, Depot: a.depotId ? d.lookup.depot(a.depotId) : 'Company-wide', Title: a.title, Detail: a.detail, 'Recommended action': a.action })))}>Alerts, now</Button>
      <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => csv('trends', m.series.map(x => ({ From: x.from, To: x.to, 'Part period': x.part, Deliveries: x.deliveries, 'On-time %': x.onTimePct, Shortages: x.shortages, 'Shortage rate %': x.shortageRate, 'Shortage value (NGN)': x.shortageNaira, Faults: x.faults, 'Safety-critical faults': x.criticalFaults, 'Theft reports': x.theft, 'Theft value (NGN)': x.theftNaira, Incidents: x.incidents, 'Maintenance cost (NGN)': x.maintNaira })))}>Trends</Button></div></Card>
    <Card><div className="p-6"><div className="mb-5"><Logo size={30} sub="Operations Intelligence" /></div><h2 className="text-lg font-semibold">Management summary</h2>
      <p className="text-mute">{depot}, last {days} days. Generated {fmtDate(new Date(d.now).toISOString())} from <b>sample data</b>.</p>
      <table className="w-full mt-4 text-left"><tbody>{lines.map(([a, b]) => <tr key={a} className="border-b border-line/70"><td className="py-1.5">{a}</td><td className="py-1.5 text-right font-medium">{b}</td></tr>)}</tbody></table>
      <h3 className="font-semibold mt-6">Management attention required</h3>
      <ul className="list-disc pl-5 mt-2 space-y-1">{groupAlerts(alerts).filter(g => g.severity === 'Critical' || g.severity === 'High').map(g => <li key={g.type}><b>{g.n}</b> {g.label.toLowerCase()}. <span className="text-mute">For example, {g.first}</span></li>)}</ul>
      <h3 className="font-semibold mt-6">Routes that run short most</h3>
      {L.routes.length ? <ul className="list-disc pl-5 mt-2">{L.routes.slice(0, 5).map(r => <li key={r.name}>{r.name}: {r.k} of {r.n} deliveries short (likely range {r.low.toFixed(0)} to {r.high.toFixed(0)}%)</li>)}</ul> : <p className="mt-2 text-mute">Not enough deliveries in this period to compare routes.</p>}
      <p className="text-[12px] text-mute mt-6">Values use the prices and tolerances in Settings, which are placeholders. Driver and route flags are statistical signals for review, not findings of wrongdoing.</p></div></Card>
    <div className="no-print"><Definitions /></div>
  </div>
}
