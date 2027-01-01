import { useEffect, useRef } from 'react'
import net from './network.json'

/** The opening picture: Nigeria's real highways on a road sign, drawing themselves out from Lagos, with tankers running along them. */
const LAGOS = [3.36, 6.45], K = Math.cos(9 * Math.PI / 180), MID = [8.55, 8.9]
const flat = (lng: number, lat: number): [number, number] => [(lng - MID[0]) * K, lat - MID[1]]
const far = (lng: number, lat: number) => Math.hypot((lng - LAGOS[0]) * K, lat - LAGOS[1])
const ROADS = net.roads.map(l => { const n = l.length / 2, xy = new Float32Array(n * 2), d = new Float32Array(n); for (let i = 0; i < n; i++) { const a = l[i * 2] * net.grid, b = l[i * 2 + 1] * net.grid; const p = flat(a, b); xy[i * 2] = p[0]; xy[i * 2 + 1] = p[1]; d[i] = far(a, b) } return { xy, d } })
const BORDER = Array.from({ length: net.border.length / 2 }, (_, i) => flat(net.border[i * 2] / 100, net.border[i * 2 + 1] / 100))
const ROUTES = net.routes.map(r => { const p = Array.from({ length: r.line.length / 2 }, (_, i) => flat(r.line[i * 2] / 100, r.line[i * 2 + 1] / 100)); const at = [0]; for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return { ...r, p, at, len: at[at.length - 1] } })
const DEPOTS: [string, number, number, 'left' | 'right'][] = [['Lagos', 3.36, 6.45, 'right'], ['Port Harcourt', 7.0, 4.78, 'right'], ['Warri', 5.75, 5.52, 'left'], ['Abuja', 7.49, 9.06, 'right'], ['Kaduna', 7.44, 10.52, 'left'], ['Kano', 8.52, 12.0, 'right']]
const DRAW = 2600, OUTER = 11.6
/** Each route carries a few tankers, spread out, some on the way back. */
const TANKERS = ROUTES.flatMap((r, i) => [0, 1].map(n => ({ r, start: ((i * 37 + n * 53) % 100) / 100, back: (i + n) % 3 === 2, lead: i === 0 && n === 0 })))
const spot = (r: (typeof ROUTES)[number], share: number): [number, number] => { const want = Math.max(0, Math.min(1, share)) * r.len; let i = 1; while (i < r.at.length - 1 && r.at[i] < want) i++; const f = (want - r.at[i - 1]) / (r.at[i] - r.at[i - 1] || 1); return [r.p[i - 1][0] + (r.p[i][0] - r.p[i - 1][0]) * f, r.p[i - 1][1] + (r.p[i][1] - r.p[i - 1][1]) * f] }

export function CountrySign() {
  const box = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLDivElement>(null), togo = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const el = box.current!, g = el.getContext('2d'); if (!g) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let w = 0, h = 0, px = 1, raf = 0, seen = true, begun = 0
    const light = { x: -999, y: -999, tx: -999, ty: -999 }, lean = { x: 0, y: 0 }
    const size = () => { const r = el.getBoundingClientRect(); w = r.width; h = r.height; px = Math.min(2, devicePixelRatio || 1); el.width = w * px; el.height = h * px; if (still) paint(1e6) }
    function paint(now: number) {
      const t = still ? 1e6 : now - begun, wide = w >= 900
      // Small and low on a phone; on a wide screen it fills the right side and runs off the edge.
      const s = wide ? Math.min(w * 0.066, h * 0.116) : w * 0.08, cx = wide ? w * 0.79 : w * 0.55, cy = wide ? h * 0.53 : h * 0.285
      lean.x += ((light.tx > 0 ? light.tx / w - .5 : 0) - lean.x) * .04; lean.y += ((light.ty > 0 ? light.ty / h - .5 : 0) - lean.y) * .04
      const yaw = still ? -.12 : -.12 + Math.sin(t / 9000) * .07 + lean.x * .16, tilt = .82 - lean.y * .12, cy1 = Math.cos(yaw), sy1 = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt)
      const at = (x: number, y: number, z = 0): [number, number, number] => { const a = x * cy1 - y * sy1, b = x * sy1 + y * cy1, k = 15 / (15 + b * st - z * ct); return [cx + a * s * k, cy - (b * ct + z * st) * s * k * 1.28, k] }
      light.x += (light.tx - light.x) * .14; light.y += (light.ty - light.y) * .14
      g!.setTransform(px, 0, 0, px, 0, 0); g!.clearRect(0, 0, w, h); g!.lineJoin = g!.lineCap = 'round'
      const edge = new Path2D(); BORDER.forEach((p, i) => { const q = at(p[0], p[1]); if (i) edge.lineTo(q[0], q[1]); else edge.moveTo(q[0], q[1]) }); edge.closePath()
      g!.fillStyle = 'rgba(0,38,27,.38)'; g!.save(); g!.translate(0, 12); g!.fill(edge); g!.restore(); g!.fillStyle = '#00724F'; g!.fill(edge); g!.strokeStyle = 'rgba(255,255,255,.5)'; g!.lineWidth = 1.2; g!.stroke(edge)
      // Roads appear as the front passes them, and shine where the visitor's headlights fall.
      const q = Math.min(1, t / DRAW), front = OUTER * (1 - (1 - q) ** 2.2), all = new Path2D(), fresh = new Path2D()
      for (const r of ROADS) { let pen = false, hot = false, last = [0, 0]; for (let i = 0; i < r.d.length; i++) { const d = r.d[i]; if (d > front) { pen = hot = false; continue } const c = at(r.xy[i * 2], r.xy[i * 2 + 1]); if (pen) all.lineTo(c[0], c[1]); else all.moveTo(c[0], c[1]); if (q < 1 && d > front - 1.1) { if (!hot && pen) fresh.moveTo(last[0], last[1]); if (pen) fresh.lineTo(c[0], c[1]); hot = pen } else hot = false; pen = true; last = c } }
      let ink: string | CanvasGradient = 'rgba(255,255,255,.42)'
      if (light.x > -500) { const G = g!.createRadialGradient(light.x, light.y, 0, light.x, light.y, 210); G.addColorStop(0, 'rgba(255,255,255,1)'); G.addColorStop(1, 'rgba(255,255,255,.42)'); ink = G }
      g!.strokeStyle = ink; g!.lineWidth = wide ? 1.1 : .8; g!.stroke(all); if (q < 1) { g!.strokeStyle = '#fff'; g!.lineWidth = 2.4; g!.stroke(fresh) }
      // Depots stand up as posts once the roads reach them.
      g!.font = `600 ${wide ? 15 : 11.5}px Overpass, sans-serif`; g!.textBaseline = 'middle'
      for (const [name, lng, lat, side] of DEPOTS) { const up = Math.max(0, Math.min(1, (front - far(lng, lat)) / 1.4)); if (!up) continue; const p = flat(lng, lat), a = at(p[0], p[1]), b = at(p[0], p[1], .62 * up); g!.strokeStyle = '#fff'; g!.lineWidth = wide ? 7 : 4.5; g!.lineCap = 'butt'; g!.beginPath(); g!.moveTo(a[0], a[1]); g!.lineTo(b[0], b[1]); g!.stroke(); g!.lineCap = 'round'; g!.globalAlpha = up; g!.fillStyle = '#fff'; g!.textAlign = side === 'left' ? 'right' : 'left'; g!.fillText(name, b[0] + (side === 'left' ? -9 : 9), b[1] + 2); g!.globalAlpha = 1 }
      const go = Math.max(0, (t - DRAW * .7) / 1000), appear = Math.min(1, go)
      if (appear) for (const k of TANKERS) {
        const u = still ? k.start : (k.start + go * 30 / k.r.km) % 1, share = k.lead ? (still ? .45 : (.12 + go * 30 / k.r.km) % 1) : k.back ? 1 - u : u, step = (k.back ? -1 : 1) * .13 / k.r.len
        const a = at(...spot(k.r, share - step)), b = at(...spot(k.r, share)), c = at(...spot(k.r, share + step * 2.2)); const dx = c[0] - b[0], dy = c[1] - b[1], m = Math.hypot(dx, dy) || 1, L = wide ? 38 : 18
        g!.globalAlpha = appear; const beam = g!.createLinearGradient(b[0], b[1], b[0] + dx / m * L, b[1] + dy / m * L); beam.addColorStop(0, 'rgba(255,255,255,.75)'); beam.addColorStop(1, 'rgba(255,255,255,0)')
        g!.fillStyle = beam; g!.beginPath(); g!.moveTo(b[0], b[1]); g!.lineTo(b[0] + dx / m * L - dy / m * L * .3, b[1] + dy / m * L + dx / m * L * .3); g!.lineTo(b[0] + dx / m * L + dy / m * L * .3, b[1] + dy / m * L - dx / m * L * .3); g!.fill()
        g!.strokeStyle = '#1C2321'; g!.lineWidth = (wide ? 9 : 5) * (k.lead ? 1.35 : 1); g!.beginPath(); g!.moveTo(a[0], a[1]); g!.lineTo(b[0], b[1]); g!.stroke(); g!.strokeStyle = '#F07D1A'; g!.lineWidth -= wide ? 3 : 2; g!.stroke(); g!.globalAlpha = 1
        if (k.lead && tag.current) { tag.current.style.transform = `translate(${b[0]}px, ${b[1]}px)`; tag.current.style.opacity = String(appear); if (togo.current) togo.current.textContent = String(Math.max(1, Math.round(k.r.km * (1 - share)))) }
      }
    }
    const loop = (now: number) => { begun ||= now; paint(now); raf = seen && !document.hidden ? requestAnimationFrame(loop) : 0 }
    const wake = () => { if (!still && !raf && seen && !document.hidden) raf = requestAnimationFrame(loop) }
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; const r = el.getBoundingClientRect(); light.tx = e.clientX - r.left; light.ty = e.clientY - r.top; if (light.x < -500) { light.x = light.tx; light.y = light.ty } }
    const ro = new ResizeObserver(size); ro.observe(el); const io = new IntersectionObserver(x => { seen = x[0].isIntersecting; wake() }); io.observe(el)
    window.addEventListener('pointermove', move); document.addEventListener('visibilitychange', wake); size(); wake()
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); window.removeEventListener('pointermove', move); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return <div className="absolute inset-0" aria-hidden="true"><canvas ref={box} className="h-full w-full block" />
    <div ref={tag} className="absolute left-0 top-0 opacity-0 pointer-events-none"><div className="ld-tag"><b>Lagos to Abuja</b><span><span ref={togo}>658</span> km to go</span></div></div></div>
}
