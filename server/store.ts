/** Where records are kept: one SQLite file. The browser demo swaps this file for `src/demo/store.ts`, which keeps them in memory. */
import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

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

const all = sql.prepare('SELECT json FROM records WHERE tbl = ?')
export const load = (table: string): Record<string, any>[] => all.all(table).map(r => JSON.parse(r.json as string))
const put = sql.prepare('INSERT INTO records (tbl, id, json) VALUES (?, ?, ?) ON CONFLICT (tbl, id) DO UPDATE SET json = excluded.json'), del = sql.prepare('DELETE FROM records WHERE tbl = ? AND id = ?')
/** Saves every row, or none. A row that is missing is deleted. */
export function save(rows: { table: string; id: string; row: Record<string, any> | undefined }[]) {
  sql.exec('BEGIN IMMEDIATE')
  try { for (const { table, id, row } of rows) { if (row) put.run(table, id, JSON.stringify(row)); else del.run(table, id) } sql.exec('COMMIT') } catch (e) { sql.exec('ROLLBACK'); throw e }
}
/** Knows which transaction the running code belongs to. */
export const scope = <T>() => { const s = new AsyncLocalStorage<T>(); return { get: () => s.getStore(), run: <R>(t: T, fn: () => Promise<R>) => s.run(t, fn) } }
