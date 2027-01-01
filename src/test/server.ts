/** Starts the real server on a free port with an in-memory database, and talks to it the way a browser does. */
import type { AddressInfo } from 'node:net'
import { createApp } from '../../server/app'
export async function startServer(o: Partial<Parameters<typeof createApp>[0]> = {}) {
  const server = createApp({ secure: false, trustProxy: true, dist: 'public', ...o }); await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  let n = 0
  /** One browser: keeps its own cookie, and has its own address unless told otherwise. */
  const browser = (ip = `10.0.0.${++n}`) => {
    let cookie = ''
    const call = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const r = await fetch(base + '/api/' + path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), 'X-Forwarded-For': ip, ...(cookie ? { Cookie: cookie } : {}), ...headers } })
      const set = r.headers.get('set-cookie'); if (set) cookie = set.includes('Max-Age=0') ? '' : set.split(';')[0]; return { status: r.status, set, headers: r.headers, body: await r.json() as any }
    }
    return { call, get cookie() { return cookie }, set cookie(c) { cookie = c } }
  }
  return { base, browser, close: () => new Promise(r => { server.closeAllConnections(); server.close(r) }) }
}
