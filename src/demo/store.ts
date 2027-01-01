/** Takes the place of `server/store.ts` in the browser demo. Nothing is kept: reloading the page starts again. */
type Row = Record<string, any>
export const sql = undefined
export const load = (_table: string): Row[] => []
export const save = (_rows: { table: string; id: string; row: Row | undefined }[]) => {}
/** One transaction at a time is enough here, because `backend.ts` answers one request at a time. */
export const scope = <T>() => { let now: T | undefined; return { get: () => now, run: async <R>(t: T, fn: () => Promise<R>) => { now = t; try { return await fn() } finally { now = undefined } } } }
