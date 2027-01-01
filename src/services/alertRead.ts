import { useSyncExternalStore } from 'react'
/** Which alerts have been read, shared by the bell and the notifications page so they always agree. */
const KEY = 'litremark_read_alerts'; const subs = new Set<() => void>()
let read: Set<string> = (() => { try { return new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return new Set<string>() } })()
export function markRead(ids: string[]) { read = new Set([...read, ...ids]); try { localStorage.setItem(KEY, JSON.stringify([...read])) } catch { /* storage unavailable */ } subs.forEach(f => f()) }
export const useRead = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => read)
