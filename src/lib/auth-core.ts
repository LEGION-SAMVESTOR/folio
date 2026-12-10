import crypto from "node:crypto";
import { COOKIE_SECRET } from "./config";
import { get } from "./db";
import type { User } from "./types";

export const COOKIE = "folio_uid";

export function sign(userId: string) {
  const mac = crypto.createHmac("sha256", COOKIE_SECRET).update(userId).digest("base64url").slice(0, 32);
  return `${userId}.${mac}`;
}

export function verify(value: string | undefined | null): string | null {
  if (!value) return null;
  const i = value.lastIndexOf(".");
  if (i < 1) return null;
  const id = value.slice(0, i);
  const a = Buffer.from(sign(id)), b = Buffer.from(value);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? id : null;
}

export function userById(id: string | null): User | null {
  return id ? get<User>("SELECT * FROM users WHERE id = ? AND active = 1", id) ?? null : null;
}

export function userFromCookieHeader(header: string | null | undefined): User | null {
  if (!header) return null;
  const m = header.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  return userById(verify(m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : null));
}
