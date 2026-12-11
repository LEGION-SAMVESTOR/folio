// Password hashing (scrypt), login ids and temporary passwords. No imports from the app, so it is easy to test.
import crypto from "node:crypto";

export const MIN_PASSWORD = 8;

export function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16);
  return `s1$${salt.toString("base64url")}$${crypto.scryptSync(pw.normalize("NFKC"), salt, 32).toString("base64url")}`;
}

export function checkPassword(pw: string, stored: string | null | undefined): boolean {
  const [v, salt, hash] = (stored ?? "").split("$");
  if (v !== "s1" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = crypto.scryptSync(pw.normalize("NFKC"), Buffer.from(salt, "base64url"), 32);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Why a password can't be used, or null when it's fine. */
export function passwordProblem(pw: string, loginId = ""): string | null {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the password`;
  if (loginId && pw.toLowerCase() === loginId.toLowerCase()) return "The password can't be the same as the ID";
  return null;
}

/** Login ids are lower-case: letters, numbers, dot, dash, underscore. */
export const cleanLoginId = (s: unknown) => String(s ?? "").trim().toLowerCase();
export function loginIdProblem(id: string): string | null {
  return /^[a-z0-9][a-z0-9._-]{1,29}$/.test(id) ? null : "The ID needs 2–30 letters or numbers (dots, dashes and underscores are fine), with no spaces";
}

/** Easy to read out: no 0/O, 1/l/I. */
export function tempPassword(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join("");
}
