import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, Badge, Button, ConfirmDialog, FormRow, Input, PageHeader, Select, useToast, EmptyState } from '@/components/ui'
import { useData } from '@/data/DataContext'
import { useAuth, ROLES } from '@/app/auth'
import { buildAlerts } from '@/services/exceptions'
import { resetData, saveSettings } from '@/data/api'
import { PRESETS } from '@/config/presets'
import { ChangePassword } from '@/app/SignIn'
import { markRead as mark, useRead } from '@/services/alertRead'
import { lagosDay } from '@/lib/util'
import { useLocation } from 'react-router-dom'
import type { ProductCode } from '@/domain/types'
import { PRODUCTS, DEFAULT_SETTINGS, settingsErrors, type AppSettings } from '@/config/settings'

export function useAlerts() {
  const d = useData(); const read = useRead(); const alerts = useMemo(() => buildAlerts(d), [d])
  return { alerts, read, unread: alerts.filter(a => !read.has(a.id)), markRead: (id: string) => mark([id]), markAll: () => mark(alerts.map(a => a.id)) }
}

export function NotificationsPage() {
  const { alerts, read, markRead, markAll } = useAlerts(); const [sev, setSev] = useState(''); const loc = useLocation(); const [type, setType] = useState(new URLSearchParams(loc.search).get('type') ?? ''); const [only, setOnly] = useState(false); const [page, setPage] = useState(0)
  const rows = alerts.filter(a => (!sev || a.severity === sev) && (!type || a.type === type) && (!only || !read.has(a.id))); const pages = Math.max(1, Math.ceil(rows.length / 20)); const cur = Math.min(page, pages - 1)
  return <div><PageHeader crumbs={['System']} title="Notifications and exceptions" desc="Expired papers, overdue servicing, open theft reports, late corrective actions and anything else that needs someone to act."
    actions={<Button variant="outline" onClick={markAll}>Mark all as read</Button>} />
    <Card><div className="flex flex-wrap gap-2 p-3 border-b border-line">
      <Select  value={sev} onChange={e => { setSev(e.target.value); setPage(0) }} aria-label="Severity"><option value="">Severity: all</option>{['Critical', 'High', 'Medium', 'Low'].map(s => <option key={s}>{s}</option>)}</Select>
      <Select  value={type} onChange={e => { setType(e.target.value); setPage(0) }} aria-label="Type"><option value="">Type: all</option>{[...new Set(alerts.map(a => a.type))].sort().map(s => <option key={s}>{s}</option>)}</Select>
      <label className="flex items-center gap-1.5"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Unread only</label><span className="ml-auto text-[12px] text-mute self-center">{rows.length} exceptions</span></div>
      <ul className="divide-y divide-line">{rows.slice(cur * 20, cur * 20 + 20).map(a => <li key={a.id} className={'flex items-start gap-3 px-4 py-2.5 ' + (read.has(a.id) ? 'opacity-60' : '')}><Badge>{a.severity}</Badge>
        <div className="min-w-0 flex-1"><div className="font-medium">{a.title}</div>{a.detail && <div className="text-[12px] text-mute">{a.detail}</div>}<div className="text-[12px] mt-0.5"><span className="text-mute">Recommended:</span> {a.action}</div></div>
        <div className="flex gap-1 shrink-0"><Link to={a.link}><Button size="sm" variant="outline">Open</Button></Link>{!read.has(a.id) && <Button size="sm" variant="ghost" onClick={() => markRead(a.id)}>Mark read</Button>}</div></li>)}</ul>
      {!rows.length && <EmptyState title="No exceptions match" hint="Change the filters." />}
      <div className="flex justify-between p-3"><span className="text-mute">Page {cur + 1} of {pages}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</Button></div></div></Card></div>
}

export function SettingsPage() {
  const d = useData(); const { canWrite, role, demo } = useAuth(); const toast = useToast(); const w = canWrite('settings')
  const [s, setS] = useState<AppSettings>(d.settings); const [preset, setPreset] = useState(PRESETS[1].key); const [confirm, setConfirm] = useState(false)
  const price = (i: number, x: Partial<AppSettings['prices'][number]>) => setS({ ...s, prices: s.prices.map((r, j) => (j === i ? { ...r, ...x } : r)) })
  const num = (v: string) => (v === '' ? 0 : Number(v))
  return <div><PageHeader crumbs={['System']} title="Settings" desc="These limits decide what the dashboard, shortages and alerts flag. Change them to match your own rules." />
    <div className="grid lg:grid-cols-2 gap-4">
      <Card className="min-w-0"><CardHeader title="Shortage tolerance by product (%)" sub="Anything above this is flagged for review. Changing it re-checks every delivery, including past ones." /><div className="px-4 pb-4 grid grid-cols-2 gap-x-4">
        {(Object.keys(s.shortageTolerancePct) as (keyof AppSettings['shortageTolerancePct'])[]).map(p => <FormRow key={p} label={p}><Input type="number" step="0.1" min="0" disabled={!w} value={s.shortageTolerancePct[p]} onChange={e => setS({ ...s, shortageTolerancePct: { ...s.shortageTolerancePct, [p]: num(e.target.value) } })} /></FormRow>)}</div></Card>
      <Card className="min-w-0"><CardHeader title="Risk severity bands (score = likelihood × impact)" sub="Highest score that still counts as each level." /><div className="px-4 pb-4 grid grid-cols-3 gap-x-4">
        {(['lowMax', 'mediumMax', 'highMax'] as const).map(k => <FormRow key={k} label={{ lowMax: 'Low up to', mediumMax: 'Medium up to', highMax: 'High up to' }[k]}><Input type="number" min="1" max="25" disabled={!w} value={s.riskBands[k]} onChange={e => setS({ ...s, riskBands: { ...s.riskBands, [k]: num(e.target.value) } })} /></FormRow>)}
        <p className="col-span-3 text-[12px] text-mute">Scores above the High limit are Critical. Changing these re-rates every risk straight away.</p></div></Card>
      <Card className="min-w-0"><CardHeader title="Alert thresholds" /><div className="px-4 pb-4 grid grid-cols-2 gap-x-4"><FormRow label="Licence warning (days)"><Input type="number" min="1" disabled={!w} value={s.licenceWarnDays} onChange={e => setS({ ...s, licenceWarnDays: num(e.target.value) })} /></FormRow>
        <FormRow label="Min. deliveries for driver watchlist"><Input type="number" min="1" disabled={!w} value={s.minDeliveriesForWatchlist} onChange={e => setS({ ...s, minDeliveriesForWatchlist: num(e.target.value) })} /></FormRow></div></Card>
      <Card className="min-w-0"><CardHeader title="Product prices (₦ per litre or kg)" sub="Each delivery uses the price in force on its own date. When a price changes, add a new line and leave the old one." /><div className="px-4 pb-4">
        <div className="space-y-2">{s.prices.map((r, i) => <div key={i} className="grid grid-cols-2 sm:grid-cols-[88px_1fr_1fr_auto] gap-2 items-center">
          <Select aria-label="Product" disabled={!w} value={r.product} onChange={e => price(i, { product: e.target.value as ProductCode })}>{Object.keys(PRODUCTS).map(p => <option key={p}>{p}</option>)}</Select>
          <Input aria-label={`${r.product} price from`} type="date" disabled={!w} value={r.from} onChange={e => price(i, { from: e.target.value })} /><Input aria-label={`${r.product} price`} type="number" min="0" disabled={!w} value={r.price} onChange={e => price(i, { price: num(e.target.value) })} />
          <Button variant="ghost" size="sm" disabled={!w} onClick={() => setS({ ...s, prices: s.prices.filter((_, j) => j !== i) })}>Remove</Button></div>)}</div>
        <Button variant="outline" size="sm" className="mt-3" disabled={!w} onClick={() => setS({ ...s, prices: [...s.prices, { product: 'PMS', from: lagosDay(d.now), price: 0 }] })}>Add a price</Button></div></Card>
      <Card className="min-w-0"><CardHeader title="Demo records" sub="Replaces every record, for everyone. Only use this while you are testing, before real records go in." /><div className="px-4 pb-4">
        <FormRow label="Dataset size"><Select value={preset} disabled={!w} onChange={e => setPreset(e.target.value)}>{PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</Select></FormRow>
        <Button variant="danger" disabled={!w} onClick={() => setConfirm(true)}>Replace everything with demo records</Button><p className="text-[12px] text-mute mt-2">All records and edits are removed. Accounts, passwords and the audit log are kept.</p></div></Card></div>
    <div className="mt-4 flex gap-2 items-center"><Button variant="primary" disabled={!w} onClick={async () => { const e = settingsErrors(s); if (e.length) return toast('err', e.join('. ')); try { await saveSettings(s); toast('ok', 'Settings saved') } catch (x) { toast('err', (x as Error).message) } }}>Save settings</Button>{!w && <span className="text-mute">{demo ? 'Settings cannot be changed in the demo.' : <>Your role ({ROLES[role!].label}) can view but not change settings.</>}</span>}</div>
    <ConfirmDialog open={confirm} danger title="Replace every record?" confirmLabel="Replace everything" onClose={() => setConfirm(false)} message={<p>Every record, including those other people entered, is replaced by the demo records. This cannot be undone. Accounts and the audit log are kept.</p>}
      onConfirm={async () => { try { await resetData(preset); setS(DEFAULT_SETTINGS); toast('ok', 'Demo records loaded') } catch (e) { toast('err', (e as Error).message) } setConfirm(false) }} /></div>
}

const PLANNED: Record<string, { phase: string; title: string; crumbs: string[]; scope: string[] }> = {
  hsse: { phase: 'Phase 4', title: 'HSSE and safety', crumbs: ['Risk & safety'], scope: ['Safety observations, near misses and toolbox talks', 'PPE compliance and safety training records', 'Vehicle safety inspections and depot audits', 'Spill management and emergency response records', 'Safety KPIs (near-miss frequency, inspection completion, training compliance)'] },
  assets: { phase: 'Phase 5', title: 'Asset management', crumbs: ['Resources'], scope: ['Non-vehicle assets: depot pumps, meters, loading arms, fire equipment', 'Inspection and calibration dates (meter calibration feeds shortage analysis)', 'Asset-linked incidents and maintenance'] },
  kpis: { phase: 'Phase 5', title: 'Performance indicators', crumbs: ['Intelligence'], scope: ['KPI catalogue with definition, owner, target and RAG status', 'Targets must be agreed with management before they are shown', 'Trend history per KPI'] },
  submissions: { phase: 'Phase 5', title: 'Data quality and submissions', crumbs: ['Intelligence'], scope: ['Departmental submission forms and register', 'Each submission is checked, reviewed and approved before it becomes a record', 'Data-quality metrics: missing fields, duplicates, late submissions'] },
}
export function PlannedPage({ id }: { id: string }) {
  const p = PLANNED[id]
  return <div><PageHeader crumbs={p.crumbs} title={p.title} desc={`Scheduled for ${p.phase}. It has not been built yet.`} />
    <Card className="min-w-0"><CardHeader title="What will go here" /><ul className="list-disc pl-9 pr-4 pb-4 space-y-1">{p.scope.map(x => <li key={x}>{x}</li>)}</ul></Card></div>
}

export function AccountPage() {
  const { user, role, demo } = useAuth(); const toast = useToast()
  return <div><PageHeader crumbs={['System']} title="Your account" desc={`${user!.name}, ${ROLES[role!].label}. ${demo ? 'It is a demo account, so it has no password.' : `You sign in with ${user!.email}. An administrator can change these.`}`} />
    {!demo && <Card className="max-w-md"><CardHeader title="Change your password" sub="Signs you out on every other device." /><div className="px-4 pb-4"><ChangePassword onDone={() => toast('ok', 'Password changed')} /></div></Card>}</div>
}
