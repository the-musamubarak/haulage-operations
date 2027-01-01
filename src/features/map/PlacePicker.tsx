import { useEffect, useRef, useState } from 'react'
import { Marker, type Map as GlMap } from 'maplibre-gl'
import { readPlace, writePlace } from '@/domain/forms'
import { loadRoads, makeMap, setBase, setData, show } from './engine'

/** A small map to mark an exact spot. Typing or pasting a point from Google Maps works too. */
export default function PlacePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const box = useRef<HTMLDivElement>(null), gl = useRef<GlMap | null>(null), pin = useRef<Marker | null>(null), latest = useRef(onChange); latest.current = onChange; const [ready, setReady] = useState(false), [fail, setFail] = useState(false)
  useEffect(() => {
    let m: GlMap; try { m = makeMap(box.current!, { small: true }) } catch { setFail(true); return } gl.current = m; let off = false
    m.once('style.load', () => { if (off) return; show(m, ['tower-names', 'towers'], false); setBase(m, true); setReady(true); loadRoads().then(x => { if (!off) setData(m, 'roads', x.roads.features) }).catch(() => {}) })
    m.getCanvas().style.cursor = 'crosshair'; m.on('click', e => latest.current(writePlace(e.lngLat))); return () => { off = true; m.remove() }
  }, [])
  useEffect(() => { const m = gl.current; if (!ready || !m) return; const p = readPlace(value); if (!p) { pin.current?.remove(); pin.current = null; return } const at: [number, number] = [p.lng, p.lat]
    if (pin.current) pin.current.setLngLat(at); else { pin.current = new Marker({ color: '#F07D1A', draggable: true }).setLngLat(at).addTo(m); pin.current.on('dragend', () => latest.current(writePlace(pin.current!.getLngLat()))); if (!m.getBounds().contains(at) || m.getZoom() < 8) m.jumpTo({ center: at, zoom: 10 }) } }, [value, ready])
  return fail ? null : <div ref={box} className="map-page mt-1.5 h-56 w-full rounded overflow-hidden border border-line" role="region" aria-label="Map to mark the spot" />
}
