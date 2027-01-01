import { Suspense, lazy, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowDown, ArrowUp, Download, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Button, Card, ConfirmDialog, EmptyState, FormRow, Input, KpiRow, Modal, PageHeader, Select, useToast } from './ui'
import { useAuth } from '@/app/auth'
import { useData } from '@/data/DataContext'
import { deleteRecord, saveRecord, type ApiError } from '@/data/api'
import { FORMS, checkForm, formFields, formValues, type FormCtx } from '@/domain/forms'
import type { TableName } from '@/domain/tables'
import { download, toCSV, fmtDate, fmtDateTime, lagosDay } from '@/lib/util'

export interface Col<T> { key: string; label: string; render?: (r: T) => ReactNode; sort?: (r: T) => string | number; csv?: (r: T) => unknown; align?: 'right'; /** Let long text run over several lines. */ wrap?: boolean }
export interface FilterDef<T> { label: string; get: (r: T) => string; options: string[] }
interface Props<T extends { id: string }> {
  module: string; table: TableName; crumbs: string[]; title: string; desc: string; rows: T[]; columns: Col<T>[]; filters?: FilterDef<T>[]
  search: (r: T) => string; noun: string; kpis?: ReactNode; extra?: ReactNode; headerActions?: ReactNode
  defaultSort?: { key: string; dir: 'asc' | 'desc' }; rowActions?: (r: T) => ReactNode; canDelete?: boolean | ((r: T) => boolean); canEdit?: (r: T) => boolean
  noCreate?: boolean; onSaved?: (row: Record<string, any>, prev?: T) => void; /** Extra columns that only appear in the CSV file. */ csvExtra?: Record<string, (r: T) => unknown>; maskKeys?: string[]
}
const PAGE = 15
const PlacePicker = lazy(() => import('@/features/map/PlacePicker'))
const hum = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())

export function ResourcePage<T extends { id: string }>(p: Props<T>) {
  const { canWrite, sensitive } = useAuth(); const d = useData(); const toast = useToast(); const { actor, userId } = useAuth()
  const ctx: FormCtx = { vehicles: d.vehicles, depots: d.depots, trips: d.trips, drivers: d.drivers, clients: d.clients, users: d.users, settings: d.settings, actor, userId, now: Date.now() }
  const writable = canWrite(p.module) && !!FORMS[p.table]
  const fieldsFor = (r?: T) => formFields(p.table, ctx, r)
  const loc = useLocation(); const [q, setQ] = useState(''); const [fv, setFv] = useState<Record<string, string>>(() => Object.fromEntries(new URLSearchParams(loc.search))); const [page, setPage] = useState(0)
  const [sort, setSort] = useState(p.defaultSort ?? null as { key: string; dir: 'asc' | 'desc' } | null)
  const [form, setForm] = useState<{ prev?: T; start: Record<string, any>; values: Record<string, any>; errors: Record<string, string> } | null>(null)
  const [view, setView] = useState<T | null>(null); const [del, setDel] = useState<T | null>(null); const [saving, setSaving] = useState(false)

  const filtered = useMemo(() => {
    let r = p.rows.filter(x => (!q || p.search(x).toLowerCase().includes(q.toLowerCase())) && (p.filters ?? []).every(f => !fv[f.label] || f.get(x) === fv[f.label]))
    const c = p.columns.find(c => c.key === sort?.key)
    if (c?.sort) { const g = c.sort; r = [...r].sort((a, b) => { const x = g(a), y = g(b); const v = x < y ? -1 : x > y ? 1 : 0; return sort!.dir === 'asc' ? v : -v }) }
    return r
  }, [p.rows, q, fv, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE)); const cur = Math.min(page, pages - 1); const slice = filtered.slice(cur * PAGE, cur * PAGE + PAGE)

  const open = (values: Record<string, any>, prev?: T) => setForm({ prev, start: values, values, errors: {} })
  const openNew = () => open(Object.fromEntries(fieldsFor().map(f => [f.key, ''])))
  const openEdit = (r: T) => open(formValues(fieldsFor(r), r), r)
  const dirty = !!form && Object.keys(form.values).some(k => form.values[k] !== form.start[k])
  async function save() {
    if (!form) return
    const { prev } = form; const fail = (errors: Record<string, string>) => setForm(f => f && { ...f, errors })
    const r = checkForm(p.table, form.values, prev, ctx); if ('errors' in r) return fail(r.errors)
    setSaving(true)
    try {
      const row = await saveRecord(p.table, form.values, prev); const ref = row[Object.keys(row).find(k => /No$|fleetId/.test(k) && k !== 'licenceNo') ?? '']
      toast('ok', `${p.noun} ${prev ? 'saved' : 'added'}${ref ? ': ' + ref : ''}`); setForm(null); if (!prev) setPage(0); p.onSaved?.(row, prev)
    } catch (e) { const f = (e as ApiError).fields; if (f) fail(f); toast('err', (e as Error).message) } finally { setSaving(false) }
  }
  function exportCsv() {
    // Stored values first, so numbers stay numbers and dates stay dates. Columns worked out on screen export the text shown.
    const value = (c: Col<T>, r: T) => { if (c.csv) return c.csv(r); if (c.key in r) return (r as any)[c.key]; const s = c.render?.(r); return typeof s === 'string' || typeof s === 'number' ? s : c.sort?.(r) }
    download(`${p.table}-${lagosDay(Date.now())}.csv`, toCSV(filtered.map(r => ({ ...Object.fromEntries(p.columns.map(c => [c.label, value(c, r)])), ...Object.fromEntries(Object.entries(p.csvExtra ?? {}).map(([k, f]) => [k, f(r)])) }))))
    toast('ok', `Exported ${filtered.length} ${p.noun.toLowerCase()} records (sample data)`)
  }
  const resolve = (k: string, v: unknown) => { const s = v == null || v === '' ? '—' : String(v)
    if (p.maskKeys?.includes(k) && !sensitive) return '••••••••'
    if (k === 'preparedBy') return ((v as string[]) ?? []).map(id => d.users.find(u => u.id === id)?.name ?? 'Former user').join(', ') || '—'; if (/ById$/.test(k)) return d.users.find(u => u.id === s)?.name ?? '—'
    if (k === 'vehicleId') return d.lookup.vehicle(s); if (k === 'driverId') return d.lookup.driver(s); if (k === 'depotId') return d.lookup.depot(s); if (k === 'clientId') return d.lookup.client(s); if (k === 'tripId') return d.trips.find(t => t.id === s)?.tripNo ?? '—'
    if (/At$|Date$|Arrival$|Expiry$/.test(k) && /^\d{4}-\d\d-\d\dT/.test(s)) return /Date$|Expiry$|expiresAt|issuedAt/.test(k) ? fmtDate(s) : fmtDateTime(s); return typeof v === 'boolean' ? (v ? 'Yes' : 'No') : s }

  return <div>
    <PageHeader crumbs={p.crumbs} title={p.title} desc={p.desc} actions={<>{p.headerActions}<Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={exportCsv} disabled={!filtered.length}>Export CSV</Button>{writable && !p.noCreate && <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={openNew}>Add {p.noun.toLowerCase()}</Button>}</>} />
    {p.kpis && <KpiRow>{p.kpis}</KpiRow>}
    {p.extra}
    <Card>
      <div className="flex flex-wrap items-center gap-2 p-3 border-b border-line">
        <div className="relative flex-1 min-w-[200px] max-w-sm"><Search className="h-4 w-4 absolute left-2.5 top-2.5 text-mute" /><Input className="pl-8" placeholder={`Search ${p.noun.toLowerCase()} records`} value={q} onChange={e => { setQ(e.target.value); setPage(0) }} aria-label="Search" /></div>
        {(p.filters ?? []).map(f => <Select key={f.label} className="w-[170px]" value={fv[f.label] ?? ''} onChange={e => { setFv({ ...fv, [f.label]: e.target.value }); setPage(0) }} aria-label={f.label}><option value="">{f.label}: all</option>{f.options.map(o => <option key={o}>{o}</option>)}</Select>)}
        <span className="ml-auto text-[12px] text-mute">{filtered.length.toLocaleString()} records</span>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left">
        <thead className="text-[12px] text-mute"><tr className="border-b border-line">{p.columns.map(c => <th key={c.key} className={'px-3 py-2 font-medium whitespace-nowrap ' + (c.align === 'right' ? 'text-right' : '')}>
          {c.sort ? <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setSort(s => ({ key: c.key, dir: s?.key === c.key && s.dir === 'asc' ? 'desc' : 'asc' }))}>{c.label}{sort?.key === c.key && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}</button> : c.label}</th>)}
          <th className="px-3 py-2 text-right font-medium md:sticky right-0 bg-panel">Actions</th></tr></thead>
        <tbody>{slice.map(r => <tr key={r.id} className="group border-b border-line/70 hover:bg-brand-50">
          {p.columns.map(c => <td key={c.key} className={'px-3 py-2 ' + (c.wrap ? 'min-w-[200px] ' : 'whitespace-nowrap ') + (c.align === 'right' ? 'text-right' : '')}>{c.render ? c.render(r) : String((r as any)[c.key] ?? '—')}</td>)}
          <td className="px-3 py-1.5 md:sticky right-0 bg-panel group-hover:bg-brand-50"><div className="flex justify-end gap-0.5">{p.rowActions?.(r)}
            <Button variant="ghost" size="icon" aria-label="View details" onClick={() => setView(r)}><Eye className="h-4 w-4" /></Button>
            {writable && (p.canEdit?.(r) ?? true) && <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>}
            {writable && (typeof p.canDelete === 'function' ? p.canDelete(r) : p.canDelete !== false) && <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDel(r)}><Trash2 className="h-4 w-4 text-bad" /></Button>}</div></td></tr>)}</tbody></table>
        {!slice.length && <EmptyState title={`No ${p.noun.toLowerCase()} records match`} hint="Clear the search or filters to see more." />}</div>
      <div className="flex items-center justify-between p-3 text-[13px] no-print"><span className="text-mute">Page {cur + 1} of {pages}</span>
        <div className="flex gap-2"><Button size="sm" variant="outline" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</Button></div></div>
    </Card>

    <Modal open={!!form} onClose={() => setForm(null)} dirty={dirty} title={form?.prev ? `Edit ${p.noun.toLowerCase()}` : `Add ${p.noun.toLowerCase()}`} footer={<><Button variant="outline" onClick={() => setForm(null)}>Cancel</Button><Button variant="primary" loading={saving} onClick={save}>Save {p.noun.toLowerCase()}</Button></>}>
      {form && fieldsFor(form.prev).map(f => f.type === 'place' ? <div key={f.key} className="mb-3">
        <FormRow label={f.label + (f.required ? ' *' : '')} error={form.errors[f.key]}><Input value={form.values[f.key] ?? ''} placeholder="Click the map, or paste a point such as 9.07650, 7.39860" onChange={e => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} /></FormRow>
        <Suspense fallback={<div className="skeleton h-56" />}><PlacePicker value={form.values[f.key] ?? ''} onChange={v => setForm(x => x && { ...x, values: { ...x.values, [f.key]: v } })} /></Suspense></div> : <FormRow key={f.key} label={f.label + (f.required || f.type === 'number' ? ' *' : '')} error={form.errors[f.key]}>
        {f.type === 'bool' ? <Select value={form.values[f.key] ?? ''} onChange={e => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })}><option value="">Select…</option><option value="true">{f.yesNo?.[0] ?? 'Yes'}</option><option value="false">{f.yesNo?.[1] ?? 'No'}</option></Select>
          : f.type === 'select' ? <Select value={form.values[f.key] ?? ''} onChange={e => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })}><option value="">Select…</option>{f.options!.map(o => typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
          : f.type === 'textarea' ? <textarea className="w-full rounded border border-line bg-panel p-2.5 min-h-[80px]" value={form.values[f.key] ?? ''} onChange={e => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} />
          : <Input type={f.type} value={form.values[f.key] ?? ''} onChange={e => setForm({ ...form, values: { ...form.values, [f.key]: e.target.value } })} />}</FormRow>)}
    </Modal>
    <Modal open={!!view} onClose={() => setView(null)} title={`${p.noun} details`} wide>
      {view && <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">{Object.entries(view).filter(([k]) => !['id', 'createdAt', 'updatedAt'].includes(k)).map(([k, v]) => <div key={k}><dt className="text-[12px] text-mute">{k === 'isSample' ? 'Sample data' : hum(k)}</dt><dd className="font-medium break-words">{resolve(k, v)}</dd></div>)}</dl>}
    </Modal>
    <ConfirmDialog open={!!del} danger title={`Delete ${p.noun.toLowerCase()}?`} confirmLabel="Delete" onClose={() => setDel(null)} message={<p>This permanently removes the record. Records with linked history cannot be deleted; deactivate them instead.</p>}
      onConfirm={async () => { try { await deleteRecord(p.table, del!.id); toast('ok', `${p.noun} deleted`) } catch (e) { toast('err', (e as Error).message) } setDel(null) }} />
  </div>
}
