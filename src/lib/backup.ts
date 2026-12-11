import fs from "node:fs";
import path from "node:path";
import { BACKUP_DIR, DB_FILE, UPLOAD_DIR } from "./config";
import { DatabaseSync } from "node:sqlite";
import { db, now, setSetting } from "./db";

export type BackupInfo = { name: string; kind: "hourly" | "daily" | "manual"; size: number; created_at: number };

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function mirrorUploads(dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of fs.readdirSync(UPLOAD_DIR)) {
    const to = path.join(dest, f);
    if (!fs.existsSync(to)) fs.copyFileSync(path.join(UPLOAD_DIR, f), to);
  }
}

/** Consistent hot backup (VACUUM INTO) + uploads mirror, to data/backups and the optional extra dir. */
export function makeBackup(kind: BackupInfo["kind"]): string {
  const name = `folio_${kind}_${stamp()}.db`;
  const file = path.join(BACKUP_DIR, name);
  try {
    db().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  } catch (e) {
    fs.rmSync(file, { force: true }); // a half-written copy must not look like a good backup
    throw e;
  }
  if (kind !== "hourly") check(file);
  mirrorUploads(path.join(BACKUP_DIR, "uploads"));
  const extra = process.env.BACKUP_EXTRA_DIR;
  if (extra) {
    try {
      fs.mkdirSync(extra, { recursive: true });
      fs.copyFileSync(file, path.join(extra, name));
      mirrorUploads(path.join(extra, "uploads"));
      setSetting("backup_extra_error", "");
    } catch (e) {
      console.error("[backup] extra location failed:", (e as Error).message);
      setSetting("backup_extra_error", (e as Error).message);
    }
  }
  prune();
  return name;
}

/** Opens the copy and checks it is sound, so a broken backup is noticed before it is needed. */
function check(file: string) {
  let problem = "";
  try {
    const copy = new DatabaseSync(file, { readOnly: true });
    try {
      const r = (copy.prepare("PRAGMA quick_check").get() as Record<string, string> | undefined)?.quick_check;
      if (r !== "ok") problem = String(r);
    } finally { copy.close(); }
  } catch (e) { problem = (e as Error).message; }
  setSetting("backup_check_error", problem);
  setSetting("backup_checked_at", String(now()));
}

export function listBackups(): BackupInfo[] {
  return fs.readdirSync(BACKUP_DIR)
    .filter((f) => /^folio_(hourly|daily|manual)_.*\.db$/.test(f))
    .map((f) => {
      const st = fs.statSync(path.join(BACKUP_DIR, f));
      return { name: f, kind: f.split("_")[1] as BackupInfo["kind"], size: st.size, created_at: st.mtimeMs };
    })
    .sort((a, b) => b.created_at - a.created_at);
}

function prune() {
  const keep = { hourly: 48, daily: 30, manual: 20 };
  const list = listBackups();
  for (const k of Object.keys(keep) as (keyof typeof keep)[]) {
    list.filter((b) => b.kind === k).slice(keep[k]).forEach((b) => fs.rmSync(path.join(BACKUP_DIR, b.name), { force: true }));
  }
}

/**
 * Restore: takes a safety backup first, then copies the chosen backup over the live DB.
 * The server must restart afterwards (the caller exits the process; PM2 brings it back).
 */
export function restoreBackup(name: string) {
  if (!/^folio_(hourly|daily|manual)_[\w-]+\.db$/.test(name)) throw new Error("Bad backup name");
  const src = path.join(BACKUP_DIR, name);
  if (!fs.existsSync(src)) throw new Error("Backup not found");
  makeBackup("manual");
  const d = db();
  d.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  d.close();
  (globalThis as any).__folioDb = undefined;
  fs.copyFileSync(src, DB_FILE);
  for (const ext of ["-wal", "-shm"]) fs.rmSync(DB_FILE + ext, { force: true });
}
