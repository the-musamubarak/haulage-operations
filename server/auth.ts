/** Accounts, passwords and sessions. Passwords, session tokens and links are only ever stored as hashes. */
import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { db, sql } from './db'
import { RuleError } from './errors'
import { atomic, createRecord, log } from './repo'
import { passwordProblem } from '@/domain/password'
import type { AppUser } from '@/domain/types'

const HOUR = 3_600_000, MIN = 60_000
export const IDLE = 8 * HOUR, LONGEST = 7 * 24 * HOUR, LINK_LIFE = 72 * HOUR
const sha = (s: string) => createHash('sha256').update(s).digest('hex'); const token = () => randomBytes(32).toString('base64url')

// scrypt at a strength OWASP lists: 32 MB and about a tenth of a second per guess.
const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const derive = (pw: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(pw.normalize('NFKC'), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))))
async function hash(pw: string) { const salt = randomBytes(16); return salt.toString('base64') + '.' + (await derive(pw, salt)).toString('base64') }
async function matches(pw: string, stored: string) { const [s, k] = stored.split('.'); return timingSafeEqual(await derive(pw, Buffer.from(s, 'base64')), Buffer.from(k, 'base64')) }
/** Checked when the email is unknown, so a wrong email takes as long as a wrong password. */
const decoy = hash(token())

const credential = (id: string) => sql.prepare('SELECT hash FROM credentials WHERE user_id = ?').get(id)?.hash as string | undefined
const store = (id: string, h: string) => sql.prepare('INSERT INTO credentials VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET hash = excluded.hash, changed_at = excluded.changed_at').run(id, h, Date.now())
export const needsSetup = () => !sql.prepare('SELECT 1 FROM credentials LIMIT 1').get()

/** Failed tries per key. Counted before the password is checked, so a burst of requests cannot slip past the limit. */
const tries = new Map<string, { n: number; until: number }>()
export function limit(keys: [string, number, number][]) {
  const now = Date.now(); if (tries.size > 10_000) for (const [k, v] of tries) if (v.until < now) tries.delete(k)
  const live = keys.map(([k, max, ms]) => { let t = tries.get(k); if (!t || t.until < now) tries.set(k, t = { n: 0, until: now + ms }); return { t, max } })
  const full = live.filter(l => l.t.n >= l.max); if (full.length) { const m = Math.ceil((Math.max(...full.map(l => l.t.until)) - now) / MIN); throw new RuleError(`Too many tries. Wait ${m} minute${m === 1 ? '' : 's'} and try again.`, 429) }
  for (const l of live) l.t.n++
  return () => { for (const l of live) l.t.n = Math.max(0, l.t.n - 1) }
}
export const forgetTries = () => tries.clear()

export function startSession(userId: string) { const t = token(), now = Date.now(); sql.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(sha(t), userId, now, now); return t }
export const endSessions = (userId: string, except = '') => sql.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(userId, except ? sha(except) : '')
/** Who a cookie belongs to. The account is read every time, so a disabled person is out at once. `active` keeps the session alive. */
export function whoIs(t: string | undefined, active: boolean): AppUser | null {
  if (!t) return null
  const now = Date.now(), h = sha(t); const s = sql.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(h) as { user_id: string; created_at: number; seen_at: number } | undefined; if (!s) return null
  const u = db.users.peek(s.user_id)
  if (now - s.seen_at > IDLE || now - s.created_at > LONGEST || u?.status !== 'Active') { sql.prepare('DELETE FROM sessions WHERE token_hash = ?').run(h); return null }
  if (active && now - s.seen_at > MIN) sql.prepare('UPDATE sessions SET seen_at = ? WHERE token_hash = ?').run(now, h)
  return u
}
export const tidy = () => { const now = Date.now(); sql.prepare('DELETE FROM sessions WHERE seen_at < ? OR created_at < ?').run(now - IDLE, now - LONGEST); sql.prepare('DELETE FROM links WHERE expires_at < ?').run(now) }

export async function signIn(email: string, password: string, ip: string) {
  const e = email.trim().toLowerCase(); const undo = limit([[`who:${e}|${ip}`, 5, 15 * MIN], [`ip:${ip}`, 30, 15 * MIN], [`email:${e}`, 50, HOUR]])
  const u = (await db.users.toArray()).find(u => u.email.trim().toLowerCase() === e); const h = u && credential(u.id)
  const ok = await matches(password, h ?? await decoy); const fresh = u && db.users.peek(u.id)
  // The password may have been reset while it was being checked.
  if (!ok || !h || fresh?.status !== 'Active' || credential(u!.id) !== h) { if (u) await log(u.name, 'SIGN-IN FAILED', 'users', u.id, 'Wrong password, or the account cannot sign in'); throw new RuleError('That email and password do not match an active account.', 401) }
  undo(); await log(u!.name, 'SIGN-IN', 'users', u!.id, 'Signed in'); return startSession(u!.id)
}
export const signOut = (t: string) => { sql.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(t)) }

const setupCode = randomBytes(6).toString('hex').match(/.{4}/g)!.join('-')
export const announceSetup = () => { if (needsSetup()) console.log(`\n  No administrator yet. Open the app and enter this setup code: ${setupCode}\n`) }
export const setupCodeForTests = () => setupCode
/** The first administrator. Needs the code from the server's own log, so a stranger who finds the site first cannot claim it. */
export async function setup(x: { code: string; name: string; email: string; password: string }, ip: string) {
  const undo = limit([[`setup:${ip}`, 10, 15 * MIN], ['setup', 100, HOUR]]); if (!needsSetup()) throw new RuleError('An administrator already exists. Sign in instead.', 409)
  if (!timingSafeEqual(Buffer.from(sha(x.code.trim().toLowerCase())), Buffer.from(sha(setupCode)))) throw new RuleError('That setup code is not right. It is in the server log.', 400, { code: 'Check the code in the server log' })
  const name = x.name.trim(), email = x.email.trim(); const fields: Record<string, string> = {}
  if (!name) fields.name = 'Enter your full name'; if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fields.email = 'Enter a full email address'
  const p = passwordProblem(x.password, { name, email }); if (p) fields.password = p
  if (Object.keys(fields).length) throw new RuleError('Check the details.', 400, fields)
  const h = await hash(x.password)
  return atomic(async () => {
    if (!needsSetup()) throw new RuleError('An administrator already exists. Sign in instead.', 409)
    const u = (await db.users.toArray()).find(u => u.name.toLowerCase() === name.toLowerCase() || u.email.toLowerCase() === email.toLowerCase()); if (u) throw new RuleError('Someone in the demo records already has that name or email.', 400, { name: 'Add a middle name' })
    const row = await createRecord('users', { name, email, role: 'superadmin', department: 'Administration', status: 'Active', access: 'Ready' }, name); store(row.id, h); undo(); return startSession(row.id)
  })
}

/** A one-time link to choose a password. Making a new one cancels the last. The person's current password keeps working until they use it. */
export async function createLink(userId: string, actor: string) {
  const u = db.users.peek(userId); if (!u) throw new RuleError('This person no longer exists.'); if (u.status !== 'Active') throw new RuleError('This account is disabled. Make it active first.')
  const t = token(), expires = Date.now() + LINK_LIFE
  await atomic(async () => { await log(actor, 'PASSWORD LINK', 'users', userId, `Created a password link for ${u.name}`); if (!credential(userId)) await db.users.update(userId, { access: 'Link created', updatedAt: new Date().toISOString() }) })
  sql.prepare('INSERT INTO links VALUES (?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at').run(sha(t), userId, expires)
  return { token: t, expires }
}
export function readLink(t: string, ip: string) {
  const undo = limit([[`link:${ip}`, 30, 15 * MIN]]); const l = sql.prepare('SELECT * FROM links WHERE token_hash = ?').get(sha(t)) as { user_id: string; expires_at: number } | undefined; const u = l && db.users.peek(l.user_id)
  if (!l || l.expires_at < Date.now() || u?.status !== 'Active') throw new RuleError('This link has expired or has already been used. Ask an administrator for a new one.', 410)
  undo(); return u
}
export async function useLink(t: string, password: string, ip: string) {
  const u = readLink(t, ip); const p = passwordProblem(password, u); if (p) throw new RuleError(p, 400, { password: p })
  const h = await hash(password)
  // Only one request can take the link, however many arrive together.
  if (!sql.prepare('DELETE FROM links WHERE token_hash = ? AND expires_at > ?').run(sha(t), Date.now()).changes) throw new RuleError('This link has already been used.', 410)
  store(u.id, h); endSessions(u.id)
  await atomic(async () => { await db.users.update(u.id, { access: 'Ready', updatedAt: new Date().toISOString() }); await log(u.name, 'PASSWORD SET', 'users', u.id, 'Chose a password with a link') }); return startSession(u.id)
}
export async function changePassword(u: AppUser, session: string, old: string, next: string) {
  const undo = limit([[`change:${u.id}`, 5, 15 * MIN]]); const h = credential(u.id)
  if (!h || !await matches(old, h)) throw new RuleError('Your current password is not right.', 400, { old: 'This is not your current password' })
  undo(); const p = old === next ? 'Choose a password you are not using now.' : passwordProblem(next, u); if (p) throw new RuleError(p, 400, { password: p })
  store(u.id, await hash(next)); endSessions(u.id, session); sql.prepare('DELETE FROM links WHERE user_id = ?').run(u.id); await log(u.name, 'PASSWORD CHANGED', 'users', u.id, 'Changed their password. Other devices were signed out.')
}
