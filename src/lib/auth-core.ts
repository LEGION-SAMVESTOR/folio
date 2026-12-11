import crypto from "node:crypto";
import { COOKIE_SECRET } from "./config";
import { get } from "./db";
import type { User } from "./types";

export const COOKIE = "folio_uid";

const mac = (payload: string) => crypto.createHmac("sha256", COOKIE_SECRET).update(payload).digest("base64url").slice(0, 32);

/** Cookie value: "<userId>~<session version>.<signature>". Changing the version signs that person out everywhere. */
export function sign(userId: string, version: number) {
  const payload = `${userId}~${version}`;
  return `${payload}.${mac(payload)}`;
}

/** The signed-in person for a cookie value: signature valid, account active, session version current. */
export function userFromToken(value: string | undefined | null): User | null {
  if (!value) return null;
  const i = value.lastIndexOf(".");
  if (i < 1) return null;
  const payload = value.slice(0, i);
  const a = Buffer.from(mac(payload)), b = Buffer.from(value.slice(i + 1));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const [id, v] = payload.split("~");
  if (!id || !v) return null; // cookies from before passwords existed
  return get<User>(
    "SELECT u.* FROM users u JOIN accounts a ON a.user_id = u.id WHERE u.id = ? AND u.active = 1 AND a.session_v = ? AND a.pass IS NOT NULL", id, Number(v)) ?? null;
}

export function userFromCookieHeader(header: string | null | undefined): User | null {
  if (!header) return null;
  const m = header.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  return userFromToken(m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null);
}
