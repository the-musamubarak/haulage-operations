/**
 * The shared database. Every record is held in memory for speed and written to one SQLite file.
 * All changes go through `transaction`: they are saved together, in the order they arrived, or not at all.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { TABLES, type Tables } from '@/domain/tables'

// Loaded this way because some build tools do not know this module yet.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
const FILE = process.env.DATA_FILE ?? ':memory:'
if (FILE !== ':memory:') mkdirSync(dirname(FILE), { recursive: true, mode: 0o700 })
export const sql = new DatabaseSync(FILE)
// One server owns the file. A second one would answer from a copy that is out of date, so it must fail to start.
sql.exec(`PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS records (tbl TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (tbl, id)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS credentials (user_id TEXT PRIMARY KEY, hash TEXT NOT NULL, changed_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS links (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL);`)

type Row = Record<string, any>
interface Tx { before: Map<string, { t: Table<any>; id: string; row: Row | undefined }> }
const current = new AsyncLocalStorage<Tx>(); let queue: Promise<unknown> = Promise.resolve()

export class Table<R extends Row> {
  private rows = new Map<string, R>()
  constructor(readonly name: string, private key = 'id') { for (const r of sql.prepare('SELECT json FROM records WHERE tbl = ?').all(name)) { const row = JSON.parse(r.json as string); this.rows.set(row[key], Object.freeze(row)) } }
  async get(id: string) { return this.rows.get(id) }
  async toArray() { return [...this.rows.values()] }
  async count() { return this.rows.size }
  filter(f: (r: R) => unknown) { const a = () => [...this.rows.values()].filter(f); return { toArray: async () => a(), count: async () => a().length } }
  where(k: string) { return { equals: (v: unknown) => ({ toArray: this.filter(r => r[k] === v).toArray, filter: (f: (r: R) => unknown) => this.filter(r => r[k] === v && f(r)) }) } }
  put(r: R) { return this.write(r[this.key], r) }
  async add(r: R) { if (this.rows.has(r[this.key])) throw new Error(`${this.name} ${r[this.key]} already exists`); return this.put(r) }
  async update(id: string, x: Partial<R>) { const r = this.rows.get(id); if (r) await this.put({ ...r, ...x }) }
  delete(id: string) { return this.write(id, undefined) }
  bulkAdd(a: R[]) { return db.transaction(async () => { for (const r of a) await this.add(r) }) }
  clear() { return db.transaction(async () => { for (const id of [...this.rows.keys()]) await this.delete(id) }) }
  private write(id: string, r: R | undefined): Promise<void> {
    return db.transaction(async () => { const tx = current.getStore()!; const k = this.name + '/' + id; if (!tx.before.has(k)) tx.before.set(k, { t: this, id, row: this.rows.get(id) }); this.set(id, r) })
  }
  /** Only for the transaction code. */
  set(id: string, r: R | undefined) { if (r) this.rows.set(id, Object.freeze({ ...r })); else this.rows.delete(id) }
  peek(id: string) { return this.rows.get(id) }
}

/** Counts changes, so a browser can ask for only what is new. It starts again with the server, which `epoch` tells the browser. */
export const changes = { epoch: randomUUID(), rev: 1, at: new Map<string, number>(), /** Told after each save. */ listeners: new Set<() => void>() }

const put = sql.prepare('INSERT INTO records (tbl, id, json) VALUES (?, ?, ?) ON CONFLICT (tbl, id) DO UPDATE SET json = excluded.json'), del = sql.prepare('DELETE FROM records WHERE tbl = ? AND id = ?')
function commit(tx: Tx) {
  const touched = [...tx.before.values()].filter(b => b.t.peek(b.id) !== b.row); if (!touched.length) return
  sql.exec('BEGIN IMMEDIATE')
  try { for (const { t, id } of touched) { const r = t.peek(id); if (r) put.run(t.name, id, JSON.stringify(r)); else del.run(t.name, id) } sql.exec('COMMIT') } catch (e) { sql.exec('ROLLBACK'); throw e }
  changes.rev++; for (const { t, id } of touched) changes.at.set(t.name + '/' + id, changes.rev)
  for (const f of changes.listeners) f()
}
const tables = Object.fromEntries(TABLES.map(n => [n, new Table(n)])) as unknown as { [K in keyof Tables]: Table<Tables[K]> }
export const db = {
  ...tables, meta: new Table<{ key: string; value: unknown }>('meta', 'key'),
  get tables(): Table<any>[] { return [...TABLES.map(n => tables[n] as Table<any>), db.meta] },
  /** Runs one at a time. A transaction inside another joins it. */
  transaction<R>(fn: () => Promise<R>): Promise<R> {
    if (current.getStore()) return fn()
    const run = async () => {
      const tx: Tx = { before: new Map() }
      try { const r = await current.run(tx, fn); commit(tx); return r } catch (e) { for (const b of tx.before.values()) b.t.set(b.id, b.row); throw e }
    }
    const p = queue.then(run, run); queue = p.catch(() => {}); return p
  },
}
