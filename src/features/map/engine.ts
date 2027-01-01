/** Everything about how the map looks. What is drawn on it comes from OpsMap.tsx. */
import { Map as GlMap, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import roadsUrl from '@/data/geo/roads.json?url'
import outsideUrl from '@/data/geo/outside.json?url'
import outline from '@/data/geo/outline.json'
import statesUrl from '@/data/geo/states.json?url'
import { createRouter, type Pt, type Router } from '@/lib/roads'
import type * as GeoJSON from 'geojson'

setWorkerUrl(new URL(workerUrl, location.href).href)
export const COUNTRY: [Pt, Pt] = [[2.4, 4.0], [14.9, 14.0]]
export const TONE = { move: '#63B3F2', late: '#F5B83D', theft: '#F0524A', incident: '#D77BE0', depot: '#DBE2DF', here: '#F07D1A' }
const FONT = ['Overpass'], BOLD = ['Overpass Bold', 'Overpass']
const OSM = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>'

let net: Promise<{ router: Router; roads: GeoJSON.FeatureCollection }> | undefined
/** The road network, loaded once. */
export const loadRoads = () => net ??= fetch(roadsUrl).then(r => { if (!r.ok) throw new Error('roads'); return r.json() }).then(x => {
  const router = createRouter(x); return { router, roads: { type: 'FeatureCollection' as const, features: router.lines().map(l => ({ type: 'Feature' as const, properties: { kind: l.kind }, geometry: { type: 'LineString' as const, coordinates: l.line } })) } }
}).catch(e => { net = undefined; throw e })

const empty = { type: 'geojson' as const, data: { type: 'FeatureCollection' as const, features: [] } }
const between = (...stops: unknown[]): any => ['interpolate', ['linear'], ['zoom'], ...stops]
const street = (id: string, x: Omit<LayerSpecification, 'id' | 'source'>): LayerSpecification => ({ id, source: 'streets', ...x } as LayerSpecification)

function style(): StyleSpecification {
  return {
    version: 8,
    sky: { 'sky-color': '#0b1316', 'horizon-color': '#3b5157', 'fog-color': '#1b2629', 'fog-ground-blend': 0.65, 'horizon-fog-blend': 0.6, 'sky-horizon-blend': 0.7, 'atmosphere-blend': between(5, 0.6, 9, 0) },
    sources: {
      photo: { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 14, attribution: '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless</a> by <a href="https://eox.at" target="_blank" rel="noopener">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0' },
      streets: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: `<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> ${OSM}` },
      // Kept twice: sharing one copy between the ground shape and the shading lowers the quality of both.
      height: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>' },
      shade: { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 12 },
      states: { type: 'geojson', data: statesUrl }, outside: { type: 'geojson', data: outsideUrl }, roads: { ...empty, attribution: OSM }, routes: empty, chosen: empty, vehicles: empty, theft: empty, incidents: empty, depots: empty, tanks: empty, towers: empty,
    },
    terrain: { source: 'height', exaggeration: 1.8 },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': '#131c1e' } },
      { id: 'land', type: 'fill', source: 'states', paint: { 'fill-color': '#223033' } },
      { id: 'photo', type: 'raster', source: 'photo', paint: { 'raster-saturation': -0.15, 'raster-brightness-max': 0.82, 'raster-contrast': 0.08, 'raster-fade-duration': 200 } },
      { id: 'shade', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': between(5, 0.55, 12, 0.3), 'hillshade-shadow-color': '#04090b', 'hillshade-highlight-color': '#8fa5a8', 'hillshade-accent-color': '#0c1517' } },
      street('green', { type: 'fill', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland', 'wetland']]], paint: { 'fill-color': '#26392f', 'fill-opacity': 0.5 } } as any),
      street('built', { type: 'fill', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'commercial', 'industrial']]], paint: { 'fill-color': '#33444a', 'fill-opacity': 0.55 } } as any),
      street('water', { type: 'fill', 'source-layer': 'water', paint: { 'fill-color': '#0a2531' } } as any),
      street('rivers', { type: 'line', 'source-layer': 'waterway', paint: { 'line-color': '#14475c', 'line-width': between(6, 0.6, 14, 3) } } as any),
      // The rest of the world is dimmed, so Nigeria stands out.
      { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': '#0b1215', 'fill-opacity': 0.72, 'fill-antialias': false } },
      { id: 'state-lines', type: 'line', source: 'states', paint: { 'line-color': '#DBE2DF', 'line-opacity': between(5, 0.45, 10, 0.2), 'line-width': between(5, 0.7, 10, 1.4), 'line-dasharray': [3, 2] } },
      street('small-roads', { type: 'line', 'source-layer': 'transportation', minzoom: 10, filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor', 'service', 'track']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': '#b9c6c4', 'line-opacity': between(10, 0.15, 14, 0.5), 'line-width': between(10, 0.4, 14, 1.6, 18, 10) } } as any),
      { id: 'roads-edge', type: 'line', source: 'roads', minzoom: 8, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#081012', 'line-opacity': 0.6, 'line-width': between(8, 2, 14, 7, 18, 22) } },
      { id: 'roads', type: 'line', source: 'roads', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'kind'], 2, '#a9b6b3', '#d9cfae'], 'line-opacity': between(5, 0.25, 8, 0.5, 12, 0.85), 'line-width': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'kind'], 2, 0.3, 0.7], 10, ['match', ['get', 'kind'], 2, 1, 1.8], 14, 4.5, 18, 16] } },
      { id: 'routes', type: 'line', source: 'routes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'late'], 1, TONE.late, TONE.move], 'line-opacity': 0.35, 'line-width': between(5, 1, 10, 2.2, 15, 5) } },
      { id: 'chosen-all', type: 'line', source: 'chosen', filter: ['==', ['get', 'part'], 'all'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': between(5, 2.5, 12, 5, 16, 9), 'line-opacity': 0.8 } },
      { id: 'chosen-done', type: 'line', source: 'chosen', filter: ['==', ['get', 'part'], 'done'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': TONE.here, 'line-width': between(5, 2.5, 12, 5, 16, 9) } },
      street('buildings', { type: 'fill-extrusion', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 4], 0, '#5d7073', 25, '#8aa0a2', 80, '#c5d3d2'], 'fill-extrusion-height': between(13, 0, 14, ['coalesce', ['get', 'render_height'], 4]), 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.88 } } as any),
      { id: 'tanks', type: 'fill-extrusion', source: 'tanks', maxzoom: 11, paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-opacity': 0.95 } },
      { id: 'towers', type: 'fill-extrusion', source: 'towers', maxzoom: 11, paint: { 'fill-extrusion-color': TONE.theft, 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-opacity': 0.72 } },
      street('place-names', { type: 'symbol', 'source-layer': 'place', minzoom: 5, filter: ['all', ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'village', 'neighbourhood']]], ['within', outline]], layout: { 'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'class'], 'city', 12, 10], 12, ['match', ['get', 'class'], 'city', 20, 'town', 15, 12]], 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99], 'text-padding': 6, 'text-max-width': 8 }, paint: { 'text-color': '#edf2f0', 'text-halo-color': 'rgba(6,12,14,.85)', 'text-halo-width': 1.4 } } as any),
      street('road-names', { type: 'symbol', 'source-layer': 'transportation_name', minzoom: 12, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name'], ['get', 'ref']], 'text-font': FONT, 'text-size': 12 }, paint: { 'text-color': '#e9dfc0', 'text-halo-color': 'rgba(6,12,14,.9)', 'text-halo-width': 1.4 } } as any),
      { id: 'incidents', type: 'circle', source: 'incidents', paint: { 'circle-radius': between(5, 3.5, 12, 7), 'circle-color': TONE.incident, 'circle-opacity': 0.9, 'circle-stroke-color': '#1C2321', 'circle-stroke-width': 1.2, 'circle-pitch-alignment': 'map' } },
      { id: 'theft-glow', type: 'circle', source: 'theft', paint: { 'circle-radius': between(5, 11, 12, 26), 'circle-color': TONE.theft, 'circle-opacity': 0.3, 'circle-blur': 1, 'circle-pitch-alignment': 'map' } },
      { id: 'theft', type: 'symbol', source: 'theft', layout: { 'icon-image': 'theft', 'icon-size': between(5, 0.5, 12, 0.85), 'icon-allow-overlap': true } },
      { id: 'vehicle-glow', type: 'circle', source: 'vehicles', paint: { 'circle-radius': between(5, 9, 12, 24), 'circle-color': ['match', ['get', 'late'], 1, TONE.late, TONE.move], 'circle-opacity': 0.32, 'circle-blur': 1, 'circle-pitch-alignment': 'map' } },
      { id: 'vehicles', type: 'symbol', source: 'vehicles', layout: { 'icon-image': ['match', ['get', 'late'], 1, 'late', 'move'], 'icon-size': between(5, 0.58, 8, 0.85, 15, 1.3), 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['step', ['zoom'], '', 8.5, ['get', 'name']], 'text-font': BOLD, 'text-size': 12, 'text-offset': [0, 1.5], 'text-optional': true }, paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(6,12,14,.9)', 'text-halo-width': 1.5 } },
      { id: 'tower-names', type: 'symbol', source: 'towers', maxzoom: 11, filter: ['has', 'label'], layout: { 'text-field': ['get', 'label'], 'text-font': BOLD, 'text-size': 12, 'text-offset': [0, 1.3] }, paint: { 'text-color': '#ffd3cf', 'text-halo-color': 'rgba(6,12,14,.9)', 'text-halo-width': 1.5 } },
      { id: 'depots', type: 'symbol', source: 'depots', layout: { 'icon-image': 'depot', 'icon-size': between(5, 0.45, 12, 0.9), 'icon-allow-overlap': true, 'text-field': ['get', 'name'], 'text-font': BOLD, 'text-size': between(5, 13, 12, 16), 'text-anchor': 'left', 'text-offset': [1, 0], 'text-optional': false, 'symbol-sort-key': 0 }, paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(6,12,14,.95)', 'text-halo-width': 1.8 } },
    ],
  }
}
const PHOTO = ['photo'], DRAWN = ['green', 'built', 'water', 'rivers']

/** Small pictures drawn here, so no image files are needed. Twice the size, for sharp screens. */
function icon(draw: (c: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; x.lineJoin = 'round'; draw(x); return x.getImageData(0, 0, 64, 64) }
const arrow = (fill: string) => icon(c => { c.beginPath(); c.moveTo(32, 6); c.lineTo(52, 56); c.lineTo(32, 45); c.lineTo(12, 56); c.closePath(); c.fillStyle = fill; c.strokeStyle = '#0b1214'; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke(); c.fill() })
const diamond = icon.bind(null, c => { c.translate(32, 32); c.rotate(Math.PI / 4); c.fillStyle = TONE.theft; c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.rect(-15, -15, 30, 30); c.stroke(); c.fill() })
const square = icon.bind(null, c => { c.fillStyle = '#1C2321'; c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.rect(14, 14, 36, 36); c.fill(); c.stroke(); c.fillStyle = TONE.here; c.fillRect(21, 33, 22, 10) })

export function makeMap(box: HTMLElement, o: { small?: boolean } = {}) {
  const map = new GlMap({ container: box, style: style(), bounds: COUNTRY, fitBoundsOptions: { padding: o.small ? 4 : 20, pitch: o.small ? 0 : 48,  bearing: 0 } as any, maxPitch: 78, minZoom: 4, maxZoom: 18.5, attributionControl: { compact: true }, canvasContextAttributes: { antialias: true },
    maxBounds: [[-8, -4], [26, 22]], locale: { 'Map.Title': 'Map of Nigeria' } })
  const pics: Record<string, ImageData> = { move: arrow(TONE.move), late: arrow(TONE.late), theft: diamond(), depot: square() }
  map.on('styleimagemissing', e => { if (pics[e.id] && !map.hasImage(e.id)) map.addImage(e.id, pics[e.id], { pixelRatio: 2 }) })
  if (o.small) map.once('load', () => map.setTerrain(null))
  // The credits open with the map, then fold into their button.
  setTimeout(() => box.querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'), o.small ? 0 : 6000)
  return map
}
export const setData = (m: GlMap, id: string, features: GeoJSON.Feature[]) => { (m.getSource(id) as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features }) }
export const show = (m: GlMap, ids: string[], on: boolean) => { for (const id of ids) if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none') }
export const setBase = (m: GlMap, photo: boolean) => { show(m, PHOTO, photo); show(m, DRAWN, !photo) }
export const point = (at: Pt, properties: Record<string, unknown>): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at } })
export const path = (line: Pt[], properties: Record<string, unknown>): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: line } })
/** A round column standing on the map. */
export function column(at: Pt, km: number, properties: Record<string, unknown>, sides = 28): GeoJSON.Feature {
  const ring = Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * 2 * Math.PI; return [at[0] + (km / (111.3 * Math.cos(at[1] * Math.PI / 180))) * Math.cos(a), at[1] + (km / 110.6) * Math.sin(a)] }); return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } }
}
