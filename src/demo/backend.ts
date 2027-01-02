/**
 * Answers the app inside the visitor's own browser, so the demo needs no server and no waiting.
 * It runs the same commands, checks and approvals as the real server. Only `npm run build:demo` includes it.
 */
import { runCommand } from '../../server/commands'
import { db } from '../../server/db'
import { RuleError } from '../../server/errors'
import { feed } from '../../server/feed'
import { resetAndSeed } from '../../server/seed'
import { DEMO_ROLES } from '@/domain/demo'

const KEY = 'litremark-demo-role'; const kept = () => { try { return sessionStorage.getItem(KEY) } catch { return null } }
const keep = (r: string) => { try { if (r) sessionStorage.setItem(KEY, r); else sessionStorage.removeItem(KEY) } catch { /* the visitor chooses again after a reload */ } }
let userId = ''; const me = () => { const u = userId ? db.users.peek(userId) : undefined; return u?.status === 'Active' ? u : null }
async function enter(role: string) {
  const r = DEMO_ROLES.find(r => r.role === role); const u = r && (await db.users.toArray()).find(u => u.role === r.role && u.status === 'Active')
  if (!u) throw new RuleError('That role is not available. Choose another one, or reload the page to start again.'); userId = u.id; keep(role); return { user: u }
}
async function answer(path: string, x: any): Promise<unknown> {
  const url = new URL(path, 'http://x/')
  if (url.pathname === '/me') return { user: me(), setup: false, demo: 'own' }
  if (url.pathname === '/try') return enter(x.role)
  if (url.pathname === '/sign-out') { userId = ''; keep(''); return {} }
  const u = me(); if (!u) throw new RuleError('Choose a role to continue.', 401)
  if (url.pathname === '/data') return feed(u, url.searchParams.get('epoch'), Number(url.searchParams.get('since')))
  if (url.pathname.startsWith('/do/')) return { result: await runCommand(url.pathname.slice(4), x, u) ?? null }
  throw new RuleError('This is switched off in the demo.', 403)
}
/** The demo records are made once, while the visitor reads the first page. Then requests are answered one at a time. */
let queue: Promise<unknown> = resetAndSeed(undefined, undefined, true).then(async () => { const r = kept(); if (r) await enter(r).catch(() => keep('')) })
export function handle(path: string, body?: unknown): Promise<any> {
  // Copied both ways, as if it had travelled, so the app and the records never share an object.
  const copy = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v))); const sent = copy(body)
  const p = queue.then(() => answer(path, sent)).then(copy); queue = p.catch(() => {}); return p
}
