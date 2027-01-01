import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { db, sql } from './db'
import { seedIfEmpty } from './seed'
import { createApp } from './app'
import { resetIfDue, wrongDatabase } from './demo'
import { endLive } from './live'
import { announceSetup, createLink, tidy } from './auth'

const env = process.env; const file = env.DATA_FILE
if (!file) { console.error('Set DATA_FILE to where the database should be kept, for example DATA_FILE=data/app.db'); process.exit(1) }
if (env.DEMO && !['0', '1'].includes(env.DEMO)) { console.error('DEMO must be 1 for the demo, or left out for the real app.'); process.exit(1) }
const demo = env.DEMO === '1'; const wrong = wrongDatabase(demo); if (wrong) { console.error(wrong); process.exit(1) }

/** One copy a day, the last 14 kept. Copy this folder somewhere else as well: a lost disk loses both. */
function backup() {
  const dir = join(dirname(file!), 'backups'); mkdirSync(dir, { recursive: true, mode: 0o700 }); const to = join(dir, new Date().toISOString().slice(0, 10) + '.db')
  if (!existsSync(to)) sql.prepare('VACUUM INTO ?').run(to)
  readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -14).forEach(f => rmSync(join(dir, f)))
}
if (process.argv[2] === 'reset-link') {
  if (demo) { console.error('The demo has no passwords.'); process.exit(1) }
  // For an administrator who is locked out. Stop the server first, because only one program can hold the database.
  const u = (await db.users.toArray()).find(u => u.email.toLowerCase() === process.argv[3]?.toLowerCase()); if (!u) { console.error('No account has that email.'); process.exit(1) }
  console.log(`Start the server again, then open this address within 72 hours:\n<your site>/#/password/${(await createLink(u.id, 'Server console')).token}`)
} else {
  if (demo) { await resetIfDue(); setInterval(() => { resetIfDue().then(done => done && console.log('The demo started fresh.'), e => console.error('The demo could not be reset', e)) }, 60_000).unref() } else await seedIfEmpty()
  const daily = () => { try { tidy(); if (!demo) backup() } catch (e) { console.error('Backup failed', e) } }; daily(); setInterval(daily, 3_600_000).unref()
  const port = Number(env.PORT ?? 3000), secure = env.INSECURE_HTTP !== '1'
  const server = createApp({ secure, trustProxy: env.TRUST_PROXY === '1', dist: env.DIST ?? 'dist', demo }).listen(port, env.HOST ?? '127.0.0.1', () => { console.log(`${demo ? 'Demo: anyone can sign in. ' : ''}Listening on port ${port}${secure ? '' : ' without https, for this computer only'}`); if (!demo) announceSetup() })
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(() => { sql.close(); process.exit(0) }); endLive(); server.closeIdleConnections(); setTimeout(() => process.exit(0), 5000).unref() })
}
