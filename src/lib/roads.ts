/** Finds the way along real highways between two places. The network is in src/data/geo/roads.json. */
export type Pt = [lng: number, lat: number]
/** One connection: from node, to node, metres, class (0 motorway, 1 trunk, 2 primary), shape. */
type Edge = [number, number, number, number, string]
export interface Network { edges: Edge[] }
export interface Route { line: Pt[]; /** Metres from the start to each point. */ at: number[]; length: number; /** False when no road connects the two, so the line is straight. */ road: boolean }

const RAD = Math.PI / 180
export function metres(a: Pt, b: Pt) { const x = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 12_742_000 * Math.asin(Math.sqrt(x)) }
function decode(s: string): Pt[] {
  const out: Pt[] = []; let i = 0, lat = 0, lng = 0; const next = () => { let r = 0, k = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << k; k += 5 } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1 }
  while (i < s.length) { lat += next(); lng += next(); out.push([lng / 1e5, lat / 1e5]) } return out
}
export function measure(line: Pt[], road = true): Route { const at = [0]; for (let i = 1; i < line.length; i++) at.push(at[i - 1] + metres(line[i - 1], line[i])); return { line, at, length: at[at.length - 1], road } }

/** The place at a share of the way, and the direction of travel there in degrees from north. */
export function along(r: Route, share: number): { point: Pt; heading: number; /** The part already travelled. */ done: Pt[] } {
  const want = Math.min(1, Math.max(0, share)) * r.length; let lo = 0, hi = r.at.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.at[m] <= want) lo = m; else hi = m }
  const a = r.line[lo], b = r.line[hi] ?? a; const span = (r.at[hi] ?? 0) - r.at[lo]; const f = span ? (want - r.at[lo]) / span : 0; const point: Pt = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
  return { point, heading: (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD + 360) % 360, done: [...r.line.slice(0, lo + 1), point] }
}

export function createRouter(net: Network) {
  const shape = (e: Edge) => decode(e[4]); const links: number[][] = []
  net.edges.forEach((e, i) => { (links[e[0]] ??= []).push(i); (links[e[1]] ??= []).push(i) })
  const shapes = new Map<number, Pt[]>(); const line = (i: number) => { let p = shapes.get(i); if (!p) shapes.set(i, p = shape(net.edges[i])); return p }
  /** The closest spot on any road: which edge, where on it, and the two ways to leave it. */
  function snap(p: Pt) {
    let best = { d: Infinity, edge: 0, seg: 0, at: p }; const k = Math.cos(p[1] * RAD)
    net.edges.forEach((_, i) => { const l = line(i); for (let n = 1; n < l.length; n++) {
      const ax = (l[n - 1][0] - p[0]) * k, ay = l[n - 1][1] - p[1], dx = (l[n][0] - l[n - 1][0]) * k, dy = l[n][1] - l[n - 1][1]; const q = dx * dx + dy * dy; const f = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0; const d = (ax + f * dx) ** 2 + (ay + f * dy) ** 2
      if (d < best.d) best = { d, edge: i, seg: n, at: [l[n - 1][0] + (l[n][0] - l[n - 1][0]) * f, l[n - 1][1] + (l[n][1] - l[n - 1][1]) * f] }
    } })
    const e = net.edges[best.edge], l = line(best.edge)
    return { edge: best.edge, ways: [{ node: e[0], path: [best.at, ...l.slice(0, best.seg).reverse()] as Pt[] }, { node: e[1], path: [best.at, ...l.slice(best.seg)] as Pt[] }] }
  }
  // Bigger roads are faster, so drivers prefer them even when they are a little longer.
  const SLOW = [0.85, 1, 1.25]; const cost = (e: Edge) => e[2] * SLOW[e[3]]
  const trees = new Map<number, { dist: Float64Array; back: Int32Array }>()
  /** Cheapest way from one node to all others (Dijkstra, with a binary heap). For each node it keeps the edge that leads back. */
  function tree(from: number) {
    const known = trees.get(from); if (known) return known
    const dist = new Float64Array(links.length).fill(Infinity), back = new Int32Array(links.length).fill(-1); dist[from] = 0; const heap: [number, number][] = [[0, from]]
    const push = (x: [number, number]) => { let i = heap.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= x[0]) break; heap[i] = heap[p]; i = p } heap[i] = x }
    const pop = () => { const top = heap[0], x = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[i] = heap[c]; i = c } heap[i] = x } return top }
    while (heap.length) { const [d, u] = pop(); if (d > dist[u]) continue; for (const i of links[u]) { const e = net.edges[i], v = e[0] === u ? e[1] : e[0], n = d + cost(e); if (n < dist[v]) { dist[v] = n; back[v] = i; push([n, v]) } } }
    const t = { dist, back }; trees.set(from, t); return t
  }
  const routes = new Map<string, Route>()
  function route(a: Pt, b: Pt): Route {
    const key = a.join() + '>' + b.join(); const known = routes.get(key); if (known) return known
    const A = snap(a), B = snap(b); let best: { cost: number; line: Pt[] } | undefined
    for (const x of A.ways) for (const y of B.ways) {
      const t = tree(x.node); const c = t.dist[y.node] + SLOW[net.edges[A.edge][3]] * measure(x.path).length + SLOW[net.edges[B.edge][3]] * measure(y.path).length; if (!(c < (best?.cost ?? Infinity))) continue
      const parts: Pt[][] = []; let u = y.node; while (u !== x.node) { const i = t.back[u], e = net.edges[i], p = line(i); parts.push(e[1] === u ? p : [...p].reverse()); u = e[0] === u ? e[1] : e[0] }
      best = { cost: c, line: [...x.path, ...parts.reverse().flat(), ...[...y.path].reverse()] }
    }
    const ok = !!best && A.edge !== B.edge; const way: Pt[] = [a]; for (const q of [...(ok ? best!.line : []), b]) { const z = way[way.length - 1]; if (z[0] !== q[0] || z[1] !== q[1]) way.push(q) }
    const r = measure(way, ok); routes.set(key, r); return r
  }
  return { route, /** Every road, for drawing. */ lines: () => net.edges.map((e, i) => ({ kind: e[3], line: line(i) })) }
}
export type Router = ReturnType<typeof createRouter>
