import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, Badge, KpiCard, KpiRow, PageHeader, Select } from '@/components/ui'
import { C, HBars, SEV, Trend } from '@/components/Charts'
import { FleetTank } from '@/components/FleetTank'
import { useData } from '@/data/DataContext'
import { buildDashboard, chartNote } from '@/services/analytics'
import { buildAlerts, groupAlerts } from '@/services/exceptions'
import { Definitions } from '@/components/Definitions'
import { DAY, fmtDate, fmtNaira, fmtNum, fmtPct } from '@/lib/util'

export default function Dashboard() {
  const d = useData(); const [days, setDays] = useState(90); const [depotId, setDepot] = useState('all')
  const m = useMemo(() => buildDashboard(d, { days, depotId }), [d, days, depotId]); const k = m.kpi
  const alerts = useMemo(() => buildAlerts(d).filter(a => depotId === 'all' || a.depotId === depotId), [d, depotId]); const where = depotId === 'all' ? 'Company-wide' : d.lookup.depot(depotId); const note = chartNote(days)
  const attention = useMemo(() => groupAlerts(alerts).filter(g => g.severity === 'Critical' || g.severity === 'High'), [alerts])
  const latestInc = [...m.s.allIncidents].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)).slice(0, 6)
  const topRisks = [...d.risks].filter(r => r.status !== 'Closed').sort((a, b) => b.residual - a.residual).slice(0, 6)
  const upcoming = m.docs.filter(c => { const t = new Date(c.expiresAt).getTime(); return t > d.now && t - d.now < 30 * DAY }).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt)).slice(0, 6)
  return <div>
    <PageHeader crumbs={['Overview']} title="Executive dashboard" desc="Vehicle status is as it stands now. Deliveries, faults, shortages and theft cover the period you choose."
      actions={<><Select value={days} onChange={e => setDays(+e.target.value)} aria-label="Period"><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={180}>Last 6 months</option><option value={365}>Last 12 months</option></Select>
        <Select value={depotId} onChange={e => setDepot(e.target.value)} aria-label="Depot"><option value="all">All depots</option>{d.depots.map(x => <option key={x.id} value={x.id}>{x.city}</option>)}</Select></>} />

    <section className="mb-7" aria-label="Fleet status now"><h2 className="font-bold text-[17px] mb-3">{fmtNum(k.fleet)} vehicles, by status now</h2><FleetTank vehicles={m.s.vehicles} /></section>

    <Card className="mb-6"><CardHeader title="Needs attention" sub={`${where}, most urgent first`} right={<Link className="text-brand-600 font-semibold whitespace-nowrap" to="/notifications">View all</Link>} />
      <ul className="grid md:grid-cols-2 border-t border-line -mb-px overflow-hidden">{attention.map(g => <li key={g.type} className="border-b border-line md:odd:border-r"><Link to={`/notifications?type=${encodeURIComponent(g.type)}`} className="flex items-center gap-3 px-4 py-2.5 h-full hover:bg-brand-50">
        <span className={'text-[22px] font-bold w-9 text-right shrink-0 ' + (g.severity === 'Critical' ? 'text-bad' : '')}>{g.n}</span><span className="min-w-0 flex-1"><span className="block font-semibold">{g.label}</span><span className="block text-[13px] text-mute truncate">{g.first}</span></span><Badge>{g.severity}</Badge></Link></li>)}</ul></Card>

    <h2 className="font-bold text-[17px] mb-2">Fleet and delivery performance</h2>
    <KpiRow className="mb-6">
      <KpiCard label="Total fleet" value={fmtNum(k.fleet)} sub={`${k.available} available`} to="/fleet" />
      <KpiCard label="Vehicles on trip" value={k.onTrip} sub={`${k.inProgress} trips in progress`} to="/trips" />
      <KpiCard label="Under maintenance" value={k.maintenance} sub={`${k.offline} inactive, suspended or out of service`} to="/maintenance" />
      <KpiCard label="Deliveries completed" value={fmtNum(k.deliveries)} sub="in period" to="/deliveries" />
      <KpiCard label="On-time delivery" value={fmtPct(k.onTimeRate)} tone={k.onTimeRate == null ? undefined : k.onTimeRate < 80 ? 'warn' : 'good'} sub={`${k.delayedNow} trips delayed now`} to="/trips" />
      <KpiCard label="On trip now" value={k.onTripShare.toFixed(0) + '%'} sub={`of usable vehicles; ${fmtPct(k.vehicleHours)} of vehicle hours in period`} />
    </KpiRow>

    <h2 className="font-bold text-[17px] mb-2">Faults, shortages and fuel theft</h2>
    <KpiRow className="mb-6">
      <KpiCard label="Open vehicle faults" value={k.openFaults} tone={k.openFaults > 30 ? 'warn' : undefined} sub={`${k.faultsInPeriod} reported in period`} to="/faults" />
      <KpiCard label="Grounded vehicles" value={k.groundedVeh} tone={k.groundedVeh ? 'bad' : 'good'} sub="open safety-critical fault" to="/faults" />
      <KpiCard label="Shortages beyond tolerance" value={k.shortages} sub={`${fmtPct(k.shortageRate)} of ${fmtNum(k.deliveries)} deliveries`} tone={(k.shortageRate ?? 0) > 6 ? 'warn' : undefined} to="/loss" />
      <KpiCard label="Shortage value" value={fmtNaira(k.shortageValue)} sub={`${k.pendingRecon} still to reconcile`} to="/loss" />
      <KpiCard label="Fuel theft reports" value={k.theftReports} sub={`${k.theftOpen} open, ${k.theftSubstantiated} substantiated`} tone={k.theftOpen ? 'warn' : undefined} to="/theft" />
      <KpiCard label="Reported theft value" value={fmtNaira(k.theftValue)} sub={k.theftDismissed ? `without ${k.theftDismissed} not substantiated` : 'estimated'} to="/theft" />
    </KpiRow>

    <h2 className="font-bold text-[17px] mb-2">Risk and accountability</h2>
    <KpiRow className="mb-6">
      <KpiCard label="Open incidents" value={k.openIncidents} to="/incidents" /><KpiCard label="Critical risks" sub="company-wide" value={k.criticalRisks} tone={k.criticalRisks ? 'bad' : 'good'} to="/risks" />
      <KpiCard label="Overdue corrective actions" sub="company-wide" value={k.overdueActions} tone={k.overdueActions ? 'bad' : 'good'} to="/actions" />
      <KpiCard label="Expired documents" value={k.expiredDocs} sub="vehicles, drivers, depots" tone={k.expiredDocs ? 'bad' : 'good'} to="/compliance?Status=Expired" />
      <KpiCard label="Service overdue" value={k.overdueService} sub="vehicles past their service date" tone={k.overdueService ? 'bad' : 'good'} to="/maintenance?Next service=Overdue" />
    </KpiRow>

    <div className="grid lg:grid-cols-2 gap-4 mb-4">
      <Card><CardHeader title="Deliveries and on-time rate" /><Trend note={note} data={m.series} bars={[{ key: 'deliveries', name: 'Deliveries' }]} lines={[{ key: 'onTimePct', name: 'On-time %', color: C.blue }]} /></Card>
      <Card><CardHeader title="Shortage rate and value"  /><Trend note={note} data={m.series} bars={[{ key: 'shortageValue', name: 'Shortage value (₦m)', color: C.accent }]} lines={[{ key: 'shortageRate', name: 'Shortage rate %', color: C.plum }]} /></Card>
      <Card><CardHeader title="Vehicle faults by system" sub="Reported in period" /><HBars data={m.faultsBySystem}  /></Card>
      <Card><CardHeader title="Fault trend" /><Trend note={note} data={m.series} bars={[{ key: 'faults', name: 'All faults' }, { key: 'criticalFaults', name: 'Safety-critical', color: C.bad }]} /></Card>
      <Card><CardHeader title="Fuel theft reports by state" /><HBars data={m.theftByState} color={C.accent} /></Card>
      <Card><CardHeader title="Theft reports and estimated value"  /><Trend note={note} data={m.series} bars={[{ key: 'theft', name: 'Reports', color: C.accent }]} lines={[{ key: 'theftValue', name: 'Est. value (₦m)', color: C.blue }]} /></Card>
      <Card><CardHeader title="Open risks by residual level" sub="Company-wide" /><HBars data={m.riskLevels} colors={SEV} /></Card>
      <Card><CardHeader title="Incident trend" /><Trend note={note} data={m.series} bars={[{ key: 'incidents', name: 'Incidents', color: C.accent }]} /></Card>
      <Card><CardHeader title="Maintenance spend" sub="Completed work, ₦ millions" /><Trend note={note} data={m.series} bars={[{ key: 'maintCost', name: 'Cost (₦m)', color: C.blue }]} /></Card>
      <Card><CardHeader title="Performance by depot" sub="Deliveries and on-time rate in period" />
        <div className="overflow-x-auto"><table className="w-full text-left"><thead className="text-[12px] text-mute"><tr className="border-b border-line"><th className="px-4 py-2">Depot</th><th className="px-4 py-2 text-right">Deliveries</th><th className="px-4 py-2 text-right">On-time</th></tr></thead>
          <tbody>{m.byDepot.map(r => <tr key={r.id} className="border-b border-line/70"><td className="px-4 py-2">{r.name}</td><td className="px-4 py-2 text-right">{fmtNum(r.deliveries)}</td><td className="px-4 py-2 text-right">{fmtPct(r.onTimePct)}</td></tr>)}</tbody></table></div></Card>
    </div>

    <div className="grid lg:grid-cols-3 gap-4">
      <Card className="min-w-0"><CardHeader title="Latest incidents" right={<Link to="/incidents" className="text-brand-600 font-medium">All</Link>} /><ul className="divide-y divide-line">{latestInc.map(i => <li key={i.id} className="px-4 py-2"><div className="flex justify-between gap-2"><span className="font-medium truncate">{i.title}</span><Badge>{i.severity}</Badge></div><div className="text-[12px] text-mute">{fmtDate(i.occurredAt)}, {i.status.toLowerCase()}</div></li>)}</ul></Card>
      <Card className="min-w-0"><CardHeader title="Top operational risks" sub="Company-wide, by residual score" right={<Link to="/risks" className="text-brand-600 font-medium">Register</Link>} /><ul className="divide-y divide-line">{topRisks.map(r => <li key={r.id} className="px-4 py-2 flex justify-between gap-2"><span className="truncate">{r.title}</span><span className="flex gap-1.5 items-center"><span className="text-mute">{r.residual}</span><Badge>{r.level}</Badge></span></li>)}</ul></Card>
      <Card className="min-w-0"><CardHeader title="Compliance deadlines (30 days)" right={<Link to="/compliance" className="text-brand-600 font-medium">All</Link>} /><ul className="divide-y divide-line">{upcoming.map(c => <li key={c.id} className="px-4 py-2"><div className="font-medium truncate">{c.type}</div><div className="text-[12px] text-mute">{c.entityLabel}, expires {fmtDate(c.expiresAt)}</div></li>)}{!upcoming.length && <li className="px-4 py-4 text-mute">Nothing expiring in the next 30 days.</li>}</ul></Card>
    </div>
    <Definitions />
  </div>
}
