import { useMemo, useState } from 'react'
import { Card, CardHeader, DemoChip, PageHeader, Badge } from '@/components/ui'
import { useData } from '@/data/DataContext'
import { fmtDateTime } from '@/lib/util'

// Schematic outline of Nigeria (approximate, not survey-grade). lng/lat pairs.
const OUTLINE: [number, number][] = [[2.7, 6.4], [4.0, 6.3], [5.0, 5.5], [5.8, 4.3], [7.0, 4.4], [8.3, 4.5], [8.6, 4.8], [9.0, 5.9], [9.7, 6.5], [10.2, 7.0], [11.0, 6.9], [11.8, 7.3], [12.5, 7.8], [13.0, 9.0], [13.7, 11.0], [14.6, 12.2], [14.6, 13.1], [13.6, 13.7], [12.0, 13.3], [10.0, 13.3], [8.5, 13.0], [7.0, 13.0], [5.5, 13.8], [4.0, 13.7], [3.6, 11.7], [3.7, 11.0], [3.1, 9.9], [2.7, 9.0], [2.7, 7.0]]
const W = 760, H = 640, X0 = 2.3, X1 = 15, Y0 = 4, Y1 = 14.2
const px = (lng: number) => ((lng - X0) / (X1 - X0)) * W, py = (lat: number) => H - ((lat - Y0) / (Y1 - Y0)) * H

type Sel = { kind: string; title: string; lines: string[] } | null
export default function OpsMap() {
  const d = useData(); const [layers, setLayers] = useState({ depots: true, vehicles: true, delayed: true, theft: true, incidents: false }); const [sel, setSel] = useState<Sel>(null)
  const moving = useMemo(() => d.trips.filter(t => ['In Transit', 'Delayed', 'Dispatched'].includes(t.status)).map(t => {
    const dep = d.depots.find(x => x.id === t.depotId)!; const a = new Date(t.dispatchAt).getTime(), b = new Date(t.expectedArrival).getTime()
    const f = Math.min(0.98, Math.max(0, (d.now - a) / (b - a))); return { t, lat: dep.lat + (t.destLat - dep.lat) * f, lng: dep.lng + (t.destLng - dep.lng) * f, f }
  }), [d])
  const recentTheft = d.theft.filter(t => d.now - new Date(t.occurredAt).getTime() < 120 * 86400000)
  const tog = (k: keyof typeof layers) => setLayers({ ...layers, [k]: !layers[k] })
  return <div>
    <PageHeader crumbs={['Overview']} title="Operations map" desc="Depots, vehicles in transit and theft reports. Vehicle positions are estimated from trip schedule progress. There is no GPS feed in this demo." actions={<DemoChip>Simulated positions</DemoChip>} />
    <div className="grid lg:grid-cols-[1fr_300px] gap-4">
      <Card><div className="flex flex-wrap gap-3 px-4 py-2 border-b border-line">{(Object.keys(layers) as (keyof typeof layers)[]).map(k => <label key={k} className="flex items-center gap-1.5 capitalize"><input type="checkbox" checked={layers[k]} onChange={() => tog(k)} />{k === 'theft' ? 'Theft reports (120 days)' : k}</label>)}</div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto bg-brand-50/50" role="img" aria-label="Schematic map of Nigeria with depots and simulated vehicle positions">
          <polygon points={OUTLINE.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')} fill="rgb(var(--panel))" stroke="rgb(var(--b500))" strokeWidth="1.5" />
          {layers.vehicles && moving.filter(m => m.t.status !== 'Delayed' || !layers.delayed).map(m => <circle key={m.t.id} cx={px(m.lng)} cy={py(m.lat)} r="4" fill="#3E6FB0" stroke="#fff" strokeWidth="1" className="cursor-pointer" onClick={() => setSel({ kind: 'Vehicle (simulated position)', title: d.lookup.vehicle(m.t.vehicleId), lines: [`${m.t.tripNo} to ${m.t.destCity}`, `${m.t.product}, ${m.t.status.toLowerCase()}`, `${Math.round(m.f * 100)}% of scheduled journey`, `Expected ${fmtDateTime(m.t.expectedArrival)}`] })} />)}
          {layers.delayed && moving.filter(m => m.t.status === 'Delayed').map(m => <circle key={m.t.id} cx={px(m.lng)} cy={py(m.lat)} r="5" fill="#D9A441" stroke="#fff" strokeWidth="1" className="cursor-pointer" onClick={() => setSel({ kind: 'Delayed vehicle (simulated position)', title: d.lookup.vehicle(m.t.vehicleId), lines: [`${m.t.tripNo} to ${m.t.destCity}`, m.t.delayReason || 'No delay reason recorded', `Expected ${fmtDateTime(m.t.expectedArrival)}`] })} />)}
          {layers.theft && recentTheft.map(t => <rect key={t.id} x={px(t.lng) - 4} y={py(t.lat) - 4} width="8" height="8" fill="#B3261E" transform={`rotate(45 ${px(t.lng)} ${py(t.lat)})`} className="cursor-pointer" onClick={() => setSel({ kind: 'Theft report', title: t.reportNo, lines: [t.type, `${t.state}, ${t.location}`, `Seal ${t.sealIntact ? 'intact' : 'broken'}`, `Status: ${t.status}`] })} />)}
          {layers.incidents && d.incidents.filter(i => d.now - new Date(i.occurredAt).getTime() < 60 * 86400000).map(i => { const dp = d.depots.find(x => x.id === i.depotId)!; return <circle key={i.id} cx={px(dp.lng) + (i.id.charCodeAt(5) % 13) - 6} cy={py(dp.lat) + (i.id.charCodeAt(6) % 13) - 6} r="2.5" fill="#A23B72" opacity=".7" /> })}
          {layers.depots && d.depots.map(p => <g key={p.id} className="cursor-pointer" onClick={() => setSel({ kind: 'Depot', title: p.name, lines: [`${p.city}, ${p.state}`, `Status: ${p.status}`, `${d.vehicles.filter(v => v.depotId === p.id).length} vehicles assigned`] })}><rect x={px(p.lng) - 7} y={py(p.lat) - 7} width="14" height="14" fill="rgb(var(--ink))" stroke="#fff" strokeWidth="1.5" rx="2" /><text x={px(p.lng) + 11} y={py(p.lat) + 4} fontSize="12" fill="rgb(var(--ink))">{p.city}</text></g>)}
        </svg>
        <p className="px-4 py-2 text-[12px] text-mute">Outline is schematic, not survey-grade. Squares are depots, blue dots vehicles in transit, amber delayed, red diamonds theft reports.</p></Card>
      <Card><CardHeader title={sel ? sel.title : 'Select a marker'} sub={sel?.kind} /><div className="px-4 pb-4 space-y-1.5">{sel ? sel.lines.map(l => <p key={l}>{l}</p>) : <p className="text-mute">Click a depot, vehicle or theft report on the map to see its details.</p>}
        <div className="pt-3 border-t border-line mt-3 space-y-1"><div className="flex justify-between"><span>In transit</span><Badge tone="info">{moving.length}</Badge></div><div className="flex justify-between"><span>Delayed</span><Badge tone="warn">{moving.filter(m => m.t.status === 'Delayed').length}</Badge></div><div className="flex justify-between"><span>Theft reports shown</span><Badge tone="bad">{recentTheft.length}</Badge></div></div></div></Card>
    </div></div>
}
