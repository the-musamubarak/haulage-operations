import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair, Maximize2, Minus, Mountain, Navigation, Plus, Search, X } from 'lucide-react'
import { Marker, type Map as GlMap } from 'maplibre-gl'
import { useData, useLive, type Data } from '@/data/DataContext'
import { CITY_LIST } from '@/data/geo'
import { along, measure, type Pt, type Route, type Router } from '@/lib/roads'
import { fmtDateTime, fmtNaira } from '@/lib/util'
import { COUNTRY, TONE, column, loadRoads, makeMap, path, point, setBase, setData, show } from './map/engine'
import { useAuth } from '@/app/auth'
import { changesBetween, type Change, type Kind } from './map/activity'

const DAYS = 86_400_000, THEFT_DAYS = 120, INCIDENT_DAYS = 60
type Sel = { kind: Kind; id: string } | null
const LAYERS = { vehicles: 'Vehicles', theft: 'Theft reports', incidents: 'Incidents', depots: 'Depots', towers: 'Theft value by state' }
type Layer = keyof typeof LAYERS
const PARTS: Record<Layer, string[]> = { vehicles: ['vehicles', 'vehicle-glow', 'routes', 'chosen-all', 'chosen-done'], theft: ['theft', 'theft-glow'], incidents: ['incidents'], depots: ['depots', 'tanks'], towers: ['towers', 'tower-names'] }
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

interface Moving { t: Data['trips'][number]; route: Route; share: number; point: Pt; heading: number; done: Pt[] }
/** Where each vehicle should be by now if it keeps to its schedule. There is no GPS feed. */
function moving(d: Data, router: Router | null, now: number): Moving[] {
  const depots = new Map(d.depots.map(x => [x.id, x]))
  return d.trips.filter(t => ['In Transit', 'Delayed', 'Dispatched'].includes(t.status) && depots.has(t.depotId)).map(t => {
    const p = depots.get(t.depotId)!, a: Pt = [p.lng, p.lat], b: Pt = [t.destLng, t.destLat]; const route = router ? router.route(a, b) : measure([a, b], false)
    const from = new Date(t.dispatchAt).getTime(), to = new Date(t.expectedArrival).getTime(); const share = Math.min(0.98, Math.max(0, (now - from) / (to - from || 1))); return { t, route, share, ...along(route, share) }
  })
}
const incidentPoint = (d: Data, i: Data['incidents'][number]): Pt | null => { if (i.pinned && i.lat != null) return [i.lng!, i.lat]; const p = d.depots.find(x => x.id === i.depotId); if (!p) return null
  // Without an exact spot it is drawn in a ring around its depot, always in the same place.
  let h = 0; for (const c of i.id) h = (h * 31 + c.charCodeAt(0)) | 0; const a = (Math.abs(h) % 360) * Math.PI / 180, r = 0.06 + (Math.abs(h >> 9) % 10) / 110; return [p.lng + r * Math.cos(a), p.lat + r * Math.sin(a)] }

/** What this person last saw here, so coming back to the map shows what has changed since. */
let seen: { who: string; d: Data; news: Change[] } | null = null

export default function OpsMap() {
  const { userId } = useAuth(); const last = useRef(seen?.who === userId ? seen : null).current
  const d = useData(), live = useLive(); const box = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null), gl = useRef<GlMap | null>(null)
  const [ready, setReady] = useState(false), [broken, setBroken] = useState(''), [thin, setThin] = useState(false), [router, setRouter] = useState<Router | null>(null)
  const [on, setOn] = useState<Record<Layer, boolean>>({ vehicles: true, theft: true, incidents: false, depots: true, towers: true }), [photo, setPhoto] = useState(true), [tilt, setTilt] = useState(true)
  const [sel, setSel] = useState<Sel>(null), [follow, setFollow] = useState(false), [jump, setJump] = useState(true), [news, setNews] = useState<Change[]>(last?.news ?? []), [q, setQ] = useState(''), [zoom, setZoom] = useState(5)
  const [now, setNow] = useState(Date.now()); useEffect(() => { const i = setInterval(() => { if (!document.hidden) setNow(Date.now()) }, 1000); return () => clearInterval(i) }, [])

  const cars = useMemo(() => moving(d, router, now), [d, router, now])
  const theft = useMemo(() => d.theft.filter(t => d.now - new Date(t.occurredAt).getTime() < THEFT_DAYS * DAYS), [d])
  const incidents = useMemo(() => d.incidents.filter(i => d.now - new Date(i.occurredAt).getTime() < INCIDENT_DAYS * DAYS), [d])
  const byState = useMemo(() => { const m = new Map<string, { n: number; value: number }>(); for (const t of theft) if (t.status !== 'Not substantiated') { const x = m.get(t.state) ?? { n: 0, value: 0 }; m.set(t.state, { n: x.n + 1, value: x.value + t.estValue }) } return m }, [theft])
  const where = useCallback((s: Sel): Pt | null => {
    if (!s) return null
    if (s.kind === 'vehicle') { const c = cars.find(c => c.t.id === s.id); if (c) return c.point; const t = d.trips.find(t => t.id === s.id); if (!t) return null; if (['Delivered', 'Under Investigation'].includes(t.status)) return [t.destLng, t.destLat]; const p = d.depots.find(p => p.id === t.depotId); return p ? [p.lng, p.lat] : null }
    if (s.kind === 'theft') { const t = d.theft.find(t => t.id === s.id); return t ? [t.lng, t.lat] : null }
    if (s.kind === 'incident') { const i = d.incidents.find(i => i.id === s.id); return i ? incidentPoint(d, i) : null }
    const p = d.depots.find(p => p.id === s.id); return p ? [p.lng, p.lat] : null
  }, [cars, d])

  // The map itself. It is made once and then only told what changed.
  useEffect(() => {
    let off = false; let m: GlMap | undefined
    loadRoads().then(x => { if (!off) setRouter(x.router) }).catch(() => {})
    document.fonts?.load('700 14px Overpass').catch(() => {}).finally(() => {
      if (off || !box.current) return
      try { m = makeMap(box.current) } catch { setBroken('This browser or computer cannot draw the 3D map. Turn on hardware acceleration in the browser settings, or use another browser.'); return }
      gl.current = m; const room = () => m!.setPadding({ left: 0, top: 40, bottom: 0, right: matchMedia('(min-width: 1024px)').matches ? 336 : 0 }); room(); m.fitBounds(COUNTRY, { pitch: 48, duration: 0, padding: 20 }); m.on('resize', room); (window as any).__map = import.meta.env.DEV ? m : undefined; const map = m
      map.once('style.load', () => { if (off) return; setReady(true); loadRoads().then(x => { if (!off) setData(map, 'roads', x.roads.features) }).catch(() => {}) })
      map.on('zoom', () => setZoom(Math.round(map.getZoom() * 4) / 4)); map.on('dragstart', () => setFollow(false))
      map.on('error', e => { if (['photo', 'streets', 'height', 'shade'].includes((e as any).sourceId)) setThin(true) }); map.on('data', e => { if ((e as any).sourceId === 'photo' && (e as any).tile) setThin(false) })
      const hit: [string, Kind][] = [['vehicles', 'vehicle'], ['theft', 'theft'], ['incidents', 'incident'], ['depots', 'depot'], ['tanks', 'depot']]
      map.on('click', e => { const near = [[e.point.x - 7, e.point.y - 7], [e.point.x + 7, e.point.y + 7]] as [[number, number], [number, number]]; for (const [layer, kind] of hit) { const f = map.queryRenderedFeatures(near, { layers: [layer] })[0]; if (f) { setFollow(false); return setSel({ kind, id: f.properties.id }) } } setSel(null) })
      for (const [l] of hit) { map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer' }); map.on('mouseleave', l, () => { map.getCanvas().style.cursor = '' }) }
    })
    return () => { off = true; m?.remove(); gl.current = null }
  }, [])

  const draw = (f: (m: GlMap) => void, deps: unknown[]) => useEffect(() => { if (ready && gl.current) f(gl.current) }, [ready, ...deps])
  draw(m => setData(m, 'vehicles', cars.map(c => point(c.point, { id: c.t.id, name: d.lookup.vehicle(c.t.vehicleId), heading: c.heading, late: c.t.status === 'Delayed' ? 1 : 0 }))), [cars])
  draw(m => setData(m, 'routes', cars.map(c => path(c.route.line, { late: c.t.status === 'Delayed' ? 1 : 0 }))), [d, router])
  draw(m => setData(m, 'theft', theft.map(t => point([t.lng, t.lat], { id: t.id }))), [theft])
  draw(m => setData(m, 'incidents', incidents.flatMap(i => { const at = incidentPoint(d, i); return at ? [point(at, { id: i.id })] : [] })), [incidents, d.depots])
  draw(m => setData(m, 'depots', d.depots.map(p => point([p.lng, p.lat], { id: p.id, name: p.city }))), [d.depots])
  // Columns keep about the same size on screen, so they are made again as the view gets closer.
  draw(m => {
    const k = 2 ** (6 - Math.max(5, zoom)); const most = Math.max(1, ...[...byState.values()].map(x => x.value)); const count = new Map<string, number>(); for (const v of d.vehicles) count.set(v.depotId, (count.get(v.depotId) ?? 0) + 1); const top = Math.max(1, ...count.values())
    setData(m, 'tanks', d.depots.flatMap(p => { const h = (18_000 + 42_000 * ((count.get(p.id) ?? 0) / top)) * k, at: Pt = [p.lng, p.lat]; const body = p.status === 'Operational' ? '#DBE2DF' : p.status === 'Limited' ? TONE.late : '#77827e'; return [column(at, 8 * k, { id: p.id, color: body, base: 0, top: h * 0.8 }), column(at, 8.15 * k, { id: p.id, color: TONE.here, base: h * 0.8, top: h * 0.9 }), column(at, 8 * k, { id: p.id, color: body, base: h * 0.9, top: h })] }))
    setData(m, 'towers', [...byState].flatMap(([state, x]) => { const c = CITY_LIST.find(c => c.state === state); return c ? [column([c.lng + 0.16 * k, c.lat - 0.1 * k], 6 * k, { top: (8_000 + 95_000 * (x.value / most)) * k, ...(zoom >= 6 ? { label: `${state} ${fmtNaira(x.value)}` } : {}) })] : [] }))
  }, [zoom, d.depots, d.vehicles, byState])
  const car = sel?.kind === 'vehicle' ? cars.find(c => c.t.id === sel.id) : undefined
  draw(m => setData(m, 'chosen', car ? [path(car.route.line, { part: 'all' }), path(car.done, { part: 'done' })] : []), [car])
  draw(m => { for (const l of Object.keys(LAYERS) as Layer[]) show(m, PARTS[l], on[l]) }, [on])
  draw(m => setBase(m, photo), [photo])
  draw(m => { if (follow && car) m.easeTo({ center: car.point, duration: still() ? 0 : 900, easing: t => t }) }, [follow, car])
  // A mark around the chosen place, and a pulse wherever something has just been saved.
  const spot = where(sel); const ring = useRef<Marker | null>(null)
  useEffect(() => { const m = gl.current; if (!m) return; if (!spot) { ring.current?.remove(); ring.current = null; return } if (!ring.current) { const e = document.createElement('div'); e.className = 'map-ring'; ring.current = new Marker({ element: e }).setLngLat(spot).addTo(m) } else ring.current.setLngLat(spot) }, [spot?.[0], spot?.[1], ready])
  const pulse = (at: Pt, tone: Change['tone']) => { const m = gl.current; if (!m) return; const e = document.createElement('div'); e.className = 'map-pulse'; e.style.setProperty('--tone', TONE[tone]); const k = new Marker({ element: e }).setLngLat(at).addTo(m); setTimeout(() => k.remove(), 12_000) }
  const fly = useCallback((at: Pt, close = 10.5) => { const m = gl.current; if (m) m.flyTo({ center: at, zoom: Math.max(m.getZoom(), close), pitch: tilt ? 60 : 0, duration: still() ? 0 : 2200 }) }, [tilt])
  const open = (s: NonNullable<Sel>, close?: number) => { setSel(s); setFollow(false); const at = where(s); if (at) fly(at, close) }

  // Live: compare each new copy of the records with the one before it.
  const before = useRef<Data>(last?.d ?? d)
  useEffect(() => { seen = { who: userId, d: before.current, news } })
  useEffect(() => {
    if (before.current === d || !(ready || broken)) return
    const c = changesBetween(before.current, d); before.current = d; if (!c.length) return
    if (c.length > 25) return setNews([])
    setNews(n => [...c, ...n].slice(0, 30)); for (const x of c) { const at = where(x); if (at) pulse(at, x.tone) }
    const first = c.find(x => x.kind === 'theft' || x.kind === 'incident') ?? c[0]; if (x(first.kind)) setOn(o => ({ ...o, [x(first.kind)!]: true })); const at = where(first); if (jump && !follow && at) { setSel({ kind: first.kind, id: first.id }); fly(at, 8.5) }
    function x(k: Kind): Layer | null { return ({ vehicle: 'vehicles', theft: 'theft', incident: 'incidents', depot: 'depots' } as const)[k] }
  }, [d, ready, broken])

  const hits = useMemo(() => { const s = q.trim().toLowerCase(); if (s.length < 2) return []; const has = (...x: (string | undefined)[]) => x.some(v => v?.toLowerCase().includes(s))
    return [...cars.filter(c => has(d.lookup.vehicle(c.t.vehicleId), c.t.tripNo, c.t.destCity, d.vehicles.find(v => v.id === c.t.vehicleId)?.plate)).map(c => ({ kind: 'vehicle' as const, id: c.t.id, name: d.lookup.vehicle(c.t.vehicleId), sub: `${c.t.tripNo} to ${c.t.destCity}` })),
      ...d.depots.filter(p => has(p.name, p.city)).map(p => ({ kind: 'depot' as const, id: p.id, name: p.name, sub: 'Depot' })), ...theft.filter(t => has(t.reportNo, t.state, t.location)).map(t => ({ kind: 'theft' as const, id: t.id, name: t.reportNo, sub: `${t.type}, ${t.state}` })),
      ...incidents.filter(i => has(i.incidentNo, i.title)).map(i => ({ kind: 'incident' as const, id: i.id, name: i.incidentNo, sub: i.title })),
      ...CITY_LIST.filter(c => has(c.city)).map(c => ({ kind: 'city' as const, id: c.city, name: c.city, sub: `${c.state} State` }))].slice(0, 7) }, [q, cars, d, theft, incidents])
  const choose = (h: (typeof hits)[number]) => { setQ(''); if (h.kind === 'city') { const c = CITY_LIST.find(c => c.city === h.id)!; setSel(null); fly([c.lng, c.lat], 12.5) } else { setOn(o => ({ ...o, [{ vehicle: 'vehicles', depot: 'depots', theft: 'theft', incident: 'incidents' }[h.kind]]: true })); open({ kind: h.kind, id: h.id }, 11.5) } }
  const count: Record<Layer, number | null> = { vehicles: cars.length, theft: theft.length, incidents: incidents.length, depots: d.depots.length, towers: null }
  const late = cars.filter(c => c.t.status === 'Delayed').length; const info = sel && details(d, sel, car)
  const tool = 'h-9 w-9 flex items-center justify-center hover:bg-white/10 aria-pressed:bg-plate aria-pressed:text-ink'

  return <div>
    <h1 className="sr-only">Operations map</h1>
    <div ref={frame} className="map-page map-wide relative bg-[#131c1e] text-white lg:h-[calc(100vh-81px)] lg:min-h-[560px] lg:overflow-hidden">
      <div className="relative h-[62vh] min-h-[380px] lg:absolute lg:inset-0 lg:h-full"><div ref={box} className="h-full w-full" role="region" aria-label="3D map of depots, vehicles, theft reports and incidents" />
        {broken && <p className="absolute inset-0 m-auto h-fit max-w-md p-6 text-center">{broken}</p>}
        {!ready && !broken && <p className="absolute inset-0 m-auto h-fit text-center text-white/80" role="status">Loading the map…</p>}
        <div className="absolute right-3 top-3 lg:right-[348px] flex flex-col gap-2 [&>div]:map-box">
          <div><button className={tool} aria-label="Zoom in" onClick={() => gl.current?.zoomIn()}><Plus className="h-4 w-4" /></button><button className={tool} aria-label="Zoom out" onClick={() => gl.current?.zoomOut()}><Minus className="h-4 w-4" /></button></div>
          <div><button className={tool} aria-label="3D view" title="3D view" aria-pressed={tilt} onClick={() => { const t = !tilt; setTilt(t); gl.current?.easeTo({ pitch: t ? 60 : 0, bearing: t ? gl.current.getBearing() : 0, duration: still() ? 0 : 800 }) }}><Mountain className="h-4 w-4" /></button>
            <button className={tool} aria-label="Show all of Nigeria" title="Show all of Nigeria" onClick={() => { setSel(null); setFollow(false); gl.current?.fitBounds(COUNTRY, { pitch: tilt ? 48 : 0, bearing: 0, padding: 20, duration: still() ? 0 : 1600 }) }}><Crosshair className="h-4 w-4" /></button>
            <button className={tool} aria-label="Full screen" title="Full screen" onClick={() => document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen?.()}><Maximize2 className="h-4 w-4" /></button></div>
        </div>
        <div className="absolute left-3 top-3 w-[min(320px,calc(100%-72px))]">
          <div className="map-box flex items-center gap-2 px-3 h-10"><Search className="h-4 w-4 text-white/70" /><input className="flex-1 min-w-0 bg-transparent outline-none placeholder:text-white/60" placeholder="Find a vehicle, trip, depot or city" aria-label="Find on the map" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hits[0]) choose(hits[0]); if (e.key === 'Escape') setQ('') }} />{q && <button aria-label="Clear" onClick={() => setQ('')}><X className="h-4 w-4" /></button>}</div>
          {q.trim().length > 1 && <ul className="map-box mt-1 py-1">{hits.map(h => <li key={h.kind + h.id}><button className="w-full text-left px-3 py-1.5 hover:bg-white/10" onClick={() => choose(h)}><b className="font-semibold">{h.name}</b><span className="block text-[12px] text-white/70 truncate">{h.sub}</span></button></li>)}{!hits.length && <li className="px-3 py-2 text-white/70">Nothing on the map matches.</li>}</ul>}
        </div>
      </div>

      <aside className="lg:absolute lg:right-3 lg:top-3 lg:bottom-3 lg:w-[324px] flex flex-col gap-2 p-3 lg:p-0 lg:overflow-y-auto" aria-label="Map details">
        {info && <section className="map-box p-4" aria-live="polite">
          <div className="flex items-start gap-2"><div className="flex-1 min-w-0"><h2 className="text-[18px] font-bold leading-tight">{info.title}</h2><p className="text-[13px] text-white/75">{info.kind}</p></div><button aria-label="Close details" onClick={() => { setSel(null); setFollow(false) }}><X className="h-4 w-4" /></button></div>
          {car && <div className="mt-3"><div className="h-1.5 rounded bg-white/20 overflow-hidden"><div className="h-full bg-plate" style={{ width: `${car.share * 100}%` }} /></div><p className="mt-1 text-[13px] text-white/80">{Math.round(car.route.length * car.share / 1000)} of {Math.round(car.route.length / 1000)} km, by its schedule</p></div>}
          <dl className="mt-3 space-y-1.5 text-[14px]">{info.rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-white/70">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
          {info.note && <p className="mt-3 text-[13px] text-white/75">{info.note}</p>}
          <div className="mt-3 flex flex-wrap gap-2">{car && <button aria-pressed={follow} className="inline-flex items-center gap-1.5 rounded border border-white/40 px-2.5 h-8 text-[13px] hover:bg-white/10 aria-pressed:bg-plate aria-pressed:text-ink aria-pressed:border-plate" onClick={() => { if (!follow) fly(car.point, 13.5); setFollow(!follow) }}><Navigation className="h-3.5 w-3.5" />{follow ? 'Following' : 'Follow'}</button>}</div>
        </section>}
        <section className="map-box p-4"><div className="flex gap-1 mb-3" role="group" aria-label="Background">{([[true, 'Satellite'], [false, 'Street map']] as const).map(([v, l]) => <button key={l} aria-pressed={photo === v} onClick={() => setPhoto(v)} className="flex-1 h-8 rounded border border-white/25 text-[13px] hover:bg-white/10 aria-pressed:bg-plate aria-pressed:text-ink aria-pressed:border-plate aria-pressed:font-semibold">{l}</button>)}</div>
          {(Object.keys(LAYERS) as Layer[]).map(l => <label key={l} className="flex items-center gap-2.5 py-1 cursor-pointer"><input type="checkbox" className="accent-[#F07D1A] h-4 w-4" checked={on[l]} onChange={() => setOn({ ...on, [l]: !on[l] })} /><Key l={l} /><span>{LAYERS[l]}</span><span className="ml-auto text-white/75">{count[l]}</span></label>)}
          <p className="mt-2 text-[12px] leading-snug text-white/65">{late} of the vehicles are delayed (amber). Theft reports cover {THEFT_DAYS} days and incidents {INCIDENT_DAYS}. Positions follow the trip schedule along the highway. There is no GPS feed yet.</p></section>
        <section className="map-box p-4 flex-1 min-h-[150px]"><div className="flex items-center gap-2"><h2 className="font-semibold">Latest changes</h2><span className="ml-auto inline-flex items-center gap-1.5 text-[13px]" role="status"><span className={'h-2 w-2 rounded-full ' + (live ? 'bg-[#4ADE80]' : 'bg-white/40')} />{live ? 'Live' : 'Every 15 seconds'}</span></div>
          <label className="flex items-center gap-2 mt-1 text-[13px] text-white/80 cursor-pointer"><input type="checkbox" className="accent-[#F07D1A]" checked={jump} onChange={() => setJump(!jump)} />Move the map to each change</label>
          {news.length ? <ul className="mt-2 -mx-2">{news.map(n => <li key={n.key}><button className="w-full text-left flex gap-2.5 px-2 py-1.5 rounded hover:bg-white/10" onClick={() => open({ kind: n.kind, id: n.id })}><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[n.tone] }} /><span className="min-w-0"><span className="block leading-snug">{n.text}</span><span className="block text-[12px] text-white/70">{n.detail}</span></span><time className="ml-auto text-[12px] text-white/70 whitespace-nowrap">{new Date(n.at).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })}</time></button></li>)}</ul>
            : <p className="mt-2 text-[13px] text-white/70">Trips, theft reports, incidents and depots appear here as soon as anyone saves them.</p>}
          {thin && <p className="mt-2 text-[12px] text-[#F5B83D]">Some map pictures could not be loaded. Vehicles, highways and borders still work.</p>}</section>
      </aside>
    </div></div>
}

function Key({ l }: { l: Layer }) {
  if (l === 'vehicles') return <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d="M8 1l5 13-5-3-5 3z" fill={TONE.move} stroke="#fff" /></svg>
  if (l === 'theft') return <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d="M8 2l6 6-6 6-6-6z" fill={TONE.theft} stroke="#fff" /></svg>
  if (l === 'incidents') return <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><circle cx="8" cy="8" r="5" fill={TONE.incident} /></svg>
  if (l === 'depots') return <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d="M2 3h12v11H2z" fill={TONE.depot} /><path d="M2 5h12v2H2z" fill={TONE.here} /></svg>
  return <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d="M2 9h3v6H2zM6.500 2h3v13h-3zM11 6h3v9h-3z" fill={TONE.theft} /></svg>
}

function details(d: Data, s: NonNullable<Sel>, car?: Moving): { title: string; kind: string; rows: [string, string][]; note?: string } | null {
  if (s.kind === 'vehicle') { const t = d.trips.find(t => t.id === s.id); if (!t) return null
    return { title: d.lookup.vehicle(t.vehicleId), kind: `${t.tripNo}, ${t.status.toLowerCase()}`, rows: [['From', d.lookup.depot(t.depotId)], ['To', `${t.destCity}, ${t.destState}`], ['Driver', d.lookup.driver(t.driverId)], ['Product', t.product], ['Left', fmtDateTime(t.dispatchAt)], ['Expected', fmtDateTime(t.expectedArrival)], ...(t.delayReason ? [['Delay', t.delayReason] as [string, string]] : [])], note: car ? Date.now() > new Date(t.expectedArrival).getTime() ? 'Past its expected time. It is shown just short of the destination until someone records the delivery.' : car.route.road ? undefined : 'No highway route was found, so a straight line is shown.' : 'This trip is not on the road now.' } }
  if (s.kind === 'theft') { const t = d.theft.find(t => t.id === s.id); if (!t) return null
    return { title: t.reportNo, kind: t.type, rows: [['Status', t.status], ['Place', t.location], ['State', t.state], ['Vehicle', d.lookup.vehicle(t.vehicleId)], ['Estimated loss', fmtNaira(t.estValue)], ['Seal', t.sealIntact ? 'Intact' : 'Broken'], ['Happened', fmtDateTime(t.occurredAt)]], note: t.pinned || t.isSample ? undefined : 'The exact spot was not given, so it is shown at the state’s main city. Edit the report to mark it.' } }
  if (s.kind === 'incident') { const i = d.incidents.find(i => i.id === s.id); if (!i) return null
    return { title: i.incidentNo, kind: i.title, rows: [['Severity', i.severity], ['Status', i.status], ['Vehicle', d.lookup.vehicle(i.vehicleId)], ['Happened', fmtDateTime(i.occurredAt)]], note: i.pinned ? undefined : `The exact spot was not given, so it is shown near ${d.lookup.depot(i.depotId)} depot.` } }
  const p = d.depots.find(p => p.id === s.id); if (!p) return null; const own = d.vehicles.filter(v => v.depotId === p.id)
  return { title: p.name, kind: `Depot in ${p.city}, ${p.state}`, rows: [['Status', p.status], ['Vehicles', String(own.length)], ['On trip now', String(own.filter(v => v.status === 'On Trip').length)], ['Available', String(own.filter(v => v.status === 'Available').length)]] }
}
