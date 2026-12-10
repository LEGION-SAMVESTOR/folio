import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import crypto from "node:crypto";
import { DB_FILE } from "./config";
import { MIGRATIONS } from "./schema.sql";

type Row = Record<string, any>;
const g = globalThis as unknown as { __folioDb?: DatabaseSync };

function open(): DatabaseSync {
  const db = new DatabaseSync(DB_FILE);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  db.exec("CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY, at INTEGER NOT NULL)");
  const done = new Set((db.prepare("SELECT n FROM _migrations").all() as Row[]).map((r) => r.n as number));
  MIGRATIONS.forEach((sql, i) => {
    const n = i + 1;
    if (done.has(n)) return;
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO _migrations (n, at) VALUES (?, ?)").run(n, Date.now());
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  });
  return db;
}

export function db(): DatabaseSync {
  if (!g.__folioDb) g.__folioDb = open();
  return g.__folioDb;
}

type P = SQLInputValue | boolean | undefined;
const norm = (params: P[]) => params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p)) as SQLInputValue[];

export function all<T = Row>(sql: string, ...params: P[]): T[] {
  return (db().prepare(sql).all(...norm(params)) as Row[]).map((r) => ({ ...r })) as T[];
}
export function get<T = Row>(sql: string, ...params: P[]): T | undefined {
  const r = db().prepare(sql).get(...norm(params)) as Row | undefined;
  return r ? ({ ...r } as T) : undefined;
}
export function run(sql: string, ...params: P[]) {
  return db().prepare(sql).run(...norm(params));
}

let depth = 0;
export function tx<T>(fn: () => T): T {
  const d = db();
  if (depth > 0) return fn();
  depth++;
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  } finally {
    depth--;
  }
}

export const uid = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
export const now = () => Date.now();

export function getSetting(key: string, fallback = ""): string {
  return get<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)?.value ?? fallback;
}
export function setSetting(key: string, value: string) {
  run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
}
