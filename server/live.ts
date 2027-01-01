/** Tells open browsers the moment something is saved, so they can ask for it. It sends only a number, never a record. */
import type { ServerResponse } from 'node:http'
import { changes } from './db'

const open = new Set<ServerResponse>()
/** `allowed` is asked again and again, so a person who is disabled or signed out stops hearing about changes. */
export function live(res: ServerResponse, allowed: () => boolean, every = 20_000) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
  const tell = () => { if (!allowed()) return res.end(); res.write(`data: ${changes.rev}\n\n`) }
  // The regular message also keeps proxies from closing a quiet connection.
  const beat = setInterval(tell, every); beat.unref(); changes.listeners.add(tell); open.add(res); tell()
  res.on('close', () => { clearInterval(beat); changes.listeners.delete(tell); open.delete(res) })
}
/** Open connections would otherwise keep the server from stopping. */
export const endLive = () => { for (const r of open) r.end() }
