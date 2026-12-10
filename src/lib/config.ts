import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const DATA_DIR = path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
export const UPLOAD_DIR = path.join(/*turbopackIgnore: true*/ DATA_DIR, "uploads");
export const BACKUP_DIR = path.join(/*turbopackIgnore: true*/ DATA_DIR, "backups");
export const DB_FILE = path.join(/*turbopackIgnore: true*/ DATA_DIR, "folio.db");
export const TIMEZONE = process.env.APP_TIMEZONE || "Asia/Kolkata";

for (const d of [DATA_DIR, UPLOAD_DIR, BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

let secret = process.env.COOKIE_SECRET || "";
if (!secret) {
  const f = path.join(DATA_DIR, "secret.key");
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"));
  secret = fs.readFileSync(f, "utf8").trim();
}
export const COOKIE_SECRET = secret;
