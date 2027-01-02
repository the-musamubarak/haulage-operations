/** The web server: signs people in, answers the app, and serves the built pages. */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { gzip as gz } from 'node:zlib'
import { z } from 'zod'
import * as auth from './auth'
import { runCommand } from './commands'
import { db } from './db'
import { DEMO_BODY, checkDemo, tryAs } from './demo'
import { RuleError } from './errors'
import { feed } from './feed'
import { live } from './live'

const gzip = promisify(gz)
export interface Options { /** False only for plain http on your own computer. */ secure: boolean; /** True when a proxy in front sets X-Forwarded-For. */ trustProxy: boolean; dist: string; /** Lets anyone in, with the demo records. main.ts checks the database first. */ demo?: boolean }
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' }
/** Where the map gets its pictures. Nothing else may be loaded from another site. The browser asks these for the area on screen; no records are sent. */
const MAP = 'https://tiles.openfreemap.org https://tiles.maps.eox.at https://s3.amazonaws.com/elevation-tiles-prod/'
const CSP = `default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; font-src 'self' data:; connect-src 'self' ${MAP}; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`

async function body(req: IncomingMessage, most = 200_000): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new RuleError('Send JSON.', 415)
  const parts: Buffer[] = []; let n = 0; for await (const c of req) { n += c.length; if (n > most) throw new RuleError('That is too large.', 413); parts.push(c) }
  try { const x = JSON.parse(Buffer.concat(parts).toString()); if (x && typeof x === 'object' && !Array.isArray(x)) return x } catch { /* reported below */ } throw new RuleError('Send JSON.')
}
const parse = <S extends z.ZodTypeAny>(s: S, x: unknown): z.infer<S> => { const r = s.safeParse(x); if (!r.success) throw new RuleError('Fill in every field.'); return r.data }
const str = z.string().min(1).max(300)

export function createApp(o: Options) {
  const NAME = o.secure ? '__Host-session' : 'session'
  const cookie = (v: string, gone = false) => `${NAME}=${v}; Path=/; HttpOnly; SameSite=Strict${o.secure ? '; Secure' : ''}${gone ? '; Max-Age=0' : ''}`
  async function api(req: IncomingMessage, url: URL, res: ServerResponse): Promise<unknown> {
    const ip = (o.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim()) || req.socket.remoteAddress || '?'
    const sid = (req.headers.cookie ?? '').split(/;\s*/).find(c => c.startsWith(NAME + '='))?.slice(NAME.length + 1); const path = url.pathname.slice(5)
    const me = auth.whoIs(sid, req.method === 'POST' || url.searchParams.get('active') === '1'); const enter = (t: string) => { if (sid) auth.signOut(sid); res.setHeader('Set-Cookie', cookie(t)); const u = auth.whoIs(t, false)!; return { user: u } }
    if (req.method === 'GET') {
      if (path === 'me') return { user: me, setup: !o.demo && auth.needsSetup(), demo: o.demo ? 'shared' : false }
      if (path === 'data') { if (!me) throw new RuleError('Sign in first.', 401); return db.transaction(() => feed(me, url.searchParams.get('epoch'), Number(url.searchParams.get('since')))) }
      throw new RuleError('Not found.', 404)
    }
    if (req.method !== 'POST') throw new RuleError('Not allowed.', 405)
    // Only our own pages may make changes. This backs up the SameSite cookie.
    const site = req.headers['sec-fetch-site'], origin = req.headers.origin
    if ((site && site !== 'same-origin' && site !== 'none') || (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host))) throw new RuleError('This request came from another site.', 403)
    const x = await body(req, o.demo ? DEMO_BODY : undefined)
    if (o.demo) {
      if (path === 'try') return enter(await tryAs(parse(z.object({ role: str }), x).role, ip))
      // No passwords, links or setup exist in the demo.
      if (path !== 'sign-out' && !path.startsWith('do/')) throw new RuleError('This is switched off in the demo.', 403)
    }
    if (path === 'sign-in') { const p = parse(z.object({ email: str, password: str }), x); return enter(await auth.signIn(p.email, p.password, ip)) }
    if (path === 'setup') return enter(await auth.setup(parse(z.object({ code: str, name: z.string().max(100), email: z.string().max(200), password: z.string().max(300) }), x), ip))
    if (path === 'link') { const u = auth.readLink(parse(z.object({ token: str }), x).token, ip); return { name: u.name, email: u.email } }
    if (path === 'link/use') { const p = parse(z.object({ token: str, password: str }), x); return enter(await auth.useLink(p.token, p.password, ip)) }
    if (path === 'sign-out') { if (sid) auth.signOut(sid); res.setHeader('Set-Cookie', cookie('', true)); return {} }
    if (!me) throw new RuleError('Your session has ended. Sign in again.', 401)
    if (path === 'password') { const p = parse(z.object({ old: str, password: str }), x); await auth.changePassword(me, sid!, p.old, p.password); return {} }
    if (o.demo) await checkDemo(path.slice(3), x.table, ip)
    if (path.startsWith('do/')) return { result: await runCommand(path.slice(3), x, me) ?? null }
    throw new RuleError('Not found.', 404)
  }
  function listen(req: IncomingMessage, res: ServerResponse) {
    const sid = (req.headers.cookie ?? '').split(/;\s*/).find(c => c.startsWith(NAME + '='))?.slice(NAME.length + 1); const ok = () => !!auth.whoIs(sid, false)
    if (!ok()) throw new RuleError('Sign in first.', 401); live(res, ok)
  }
  async function send(req: IncomingMessage, res: ServerResponse, status: number, type: string, data: Buffer | string) {
    let b = Buffer.from(data as string); res.setHeader('Content-Type', type)
    if (b.length > 1000 && !/png|woff/.test(type)) { res.setHeader('Vary', 'Accept-Encoding'); if (/\bgzip\b/.test(String(req.headers['accept-encoding']))) { b = await gzip(b); res.setHeader('Content-Encoding', 'gzip') } }
    res.writeHead(status, { 'Content-Length': b.length }); res.end(req.method === 'HEAD' ? undefined : b)
  }
  async function file(req: IncomingMessage, res: ServerResponse, url: URL) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, 'text/plain', 'Not allowed')
    const root = resolve(o.dist); let want: string; try { want = decodeURIComponent(url.pathname) } catch { want = '/' } const at = normalize(join(root, want === '/' ? 'index.html' : want))
    if (!at.startsWith(root + sep) || want.includes('\0')) return send(req, res, 404, 'text/plain', 'Not found')
    try { const b = await readFile(at); res.setHeader('Cache-Control', want.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'); return send(req, res, 200, TYPES[extname(at)] ?? 'application/octet-stream', b) } catch { return send(req, res, 404, 'text/plain', 'Not found') }
  }
  return createServer(async (req, res) => {
    for (const [k, v] of Object.entries({ 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', ...(o.secure ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}) })) res.setHeader(k, v)
    try {
      const url = new URL(req.url ?? '/', 'http://x'); if (!url.pathname.startsWith('/api/')) return await file(req, res, url)
      res.setHeader('Cache-Control', 'no-store')
      try { if (url.pathname === '/api/live' && req.method === 'GET') return listen(req, res); await send(req, res, 200, 'application/json', JSON.stringify(await api(req, url, res))) } catch (e) {
        if (!(e instanceof RuleError)) console.error(new Date().toISOString(), req.method, url.pathname, e)
        const r = e instanceof RuleError ? e : new RuleError('Something went wrong on the server. Nothing was saved.', 500); await send(req, res, r.status, 'application/json', JSON.stringify({ error: r.message, fields: r.fields }))
      }
    } catch (e) { console.error(e); if (!res.headersSent) res.writeHead(500); res.end() }
  })
}
