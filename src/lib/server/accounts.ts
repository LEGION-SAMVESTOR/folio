import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DATA_DIR } from "../config";
import { all, get, now, run, uid } from "../db";
import { PALETTE } from "../types";

export type SignupRequest = { id: string; name: string; login_id: string; created_at: number };
export type AccountInfo = { user_id: string; login_id: string; has_password: number; must_change: number; last_login_at: number | null };

/** True until an active admin has a password: the login screen then shows first-time setup. */
export function needsSetup(): boolean {
  return !get("SELECT 1 FROM users u JOIN accounts a ON a.user_id = u.id WHERE u.active = 1 AND u.is_admin = 1 AND a.pass IS NOT NULL LIMIT 1");
}

/** The workspace has one admin: the first one made. */
export function mainAdmin() {
  return get<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_admin = 1 ORDER BY created_at, rowid LIMIT 1");
}

/** Where `npm run reset-admin` leaves the admin's temporary password. Removed once they choose their own. */
export const ADMIN_LOGIN_FILE = path.join(/*turbopackIgnore: true*/ DATA_DIR, "admin-login.txt");
export function clearAdminLogin() { fs.rmSync(ADMIN_LOGIN_FILE, { force: true }); }

const CODE_FILE = path.join(/*turbopackIgnore: true*/ DATA_DIR, "setup-code.txt");
/** One-time code, readable only on the server machine, so a stranger on the network can't claim the admin account. */
export function setupCode(): string {
  try {
    const c = fs.readFileSync(CODE_FILE, "utf8").match(/[A-Z0-9]{4}-[A-Z0-9]{4}/)?.[0];
    if (c) return c;
  } catch { /* not made yet */ }
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const part = () => Array.from({ length: 4 }, () => abc[crypto.randomInt(abc.length)]).join("");
  const code = `${part()}-${part()}`;
  fs.writeFileSync(CODE_FILE, `Folio first-time setup code: ${code}\r\nType it on the Folio login screen to set the admin password.\r\n`);
  return code;
}
export function clearSetupCode() { fs.rmSync(CODE_FILE, { force: true }); }

export function loginIdTaken(loginId: string, exceptUser?: string): boolean {
  return !!get("SELECT 1 FROM accounts WHERE login_id = ? AND user_id != ?", loginId, exceptUser ?? "")
    || !!get("SELECT 1 FROM signup_requests WHERE login_id = ?", loginId);
}

export function signupRequests(): SignupRequest[] {
  return all<SignupRequest>("SELECT id, name, login_id, created_at FROM signup_requests ORDER BY created_at");
}
export function pendingCount(): number {
  return get<{ n: number }>("SELECT count(*) AS n FROM signup_requests")?.n ?? 0;
}
export function accountList(): AccountInfo[] {
  return all<AccountInfo>("SELECT user_id, login_id, pass IS NOT NULL AS has_password, must_change, last_login_at FROM accounts");
}

/** Makes the person + their account. Call inside tx(). */
export function createPerson(o: { name: string; loginId: string; pass: string; admin?: boolean; mustChange?: boolean }): string {
  const n = get<{ n: number }>("SELECT count(*) AS n FROM users")?.n ?? 0;
  const id = uid();
  run("INSERT INTO users (id, name, color, is_admin, active, created_at) VALUES (?,?,?,?,1,?)", id, o.name, PALETTE[n % PALETTE.length], o.admin ? 1 : 0, now());
  run("INSERT INTO accounts (user_id, login_id, pass, must_change, session_v) VALUES (?,?,?,?,1)", id, o.loginId, o.pass, o.mustChange ? 1 : 0);
  return id;
}

/** Sets or replaces a person's id and password and signs them out everywhere. */
export function setAccount(userId: string, o: { loginId: string; pass: string; mustChange: boolean }) {
  run(
    `INSERT INTO accounts (user_id, login_id, pass, must_change, session_v) VALUES (?,?,?,?,1)
     ON CONFLICT(user_id) DO UPDATE SET login_id = excluded.login_id, pass = excluded.pass, must_change = excluded.must_change, session_v = session_v + 1`,
    userId, o.loginId, o.pass, o.mustChange ? 1 : 0);
}

// ---- slow down password guessing: 5 wrong tries on an id = wait a minute ----
type Try = { n: number; until: number };
const g = globalThis as unknown as { __folioTries?: Map<string, Try> };
const tries: Map<string, Try> = (g.__folioTries ??= new Map());
export function checkThrottle(key: string) {
  const t = tries.get(key);
  if (t && t.until > now()) throw new Error(`Too many wrong tries. Wait ${Math.ceil((t.until - now()) / 1000)} seconds and try again.`);
}
export function wrongTry(key: string) {
  const t = tries.get(key) ?? { n: 0, until: 0 };
  t.n++;
  if (t.n >= 5) { t.n = 0; t.until = now() + 60_000; }
  if (tries.size > 5000) tries.clear();
  tries.set(key, t);
}
export function clearTries(key: string) { tries.delete(key); }
