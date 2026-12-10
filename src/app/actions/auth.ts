"use server";
import { safe } from "@/lib/safe-action";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, sign } from "@/lib/auth-core";
import { get, getSetting, now, run, uid } from "@/lib/db";
import { PALETTE } from "@/lib/types";
import { seedWorkspace } from "@/lib/server/seed";
import { getPrefs } from "@/lib/server/appearance";

async function setCookie(userId: string) {
  (await cookies()).set(COOKIE, sign(userId), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
}

async function loginAs__impl(userId: string, next?: string) {
  const u = get("SELECT id FROM users WHERE id = ? AND active = 1", userId);
  if (!u) throw new Error("Unknown person");
  await setCookie(userId);
  redirect(next && next.startsWith("/") && next !== "/" ? next : getPrefs(userId).landing);
}

async function addSelf__impl(formData: FormData) {
  const name = String(formData.get("name") || "").trim().slice(0, 60);
  if (!name) throw new Error("Enter a name");
  const count = get<{ n: number }>("SELECT count(*) AS n FROM users")?.n ?? 0;
  if (count > 0 && getSetting("allow_self_signup", "1") !== "1") throw new Error("Ask an admin to add you");
  if (get("SELECT 1 FROM users WHERE lower(name) = lower(?) AND active = 1", name)) throw new Error("That name is already taken — pick it from the list");
  const id = uid();
  run("INSERT INTO users (id, name, color, is_admin, active, created_at) VALUES (?,?,?,?,1,?)", id, name, PALETTE[count % PALETTE.length], count === 0 ? 1 : 0, now());
  if (count === 0) seedWorkspace(id);
  await setCookie(id);
  redirect("/");
}

async function logout__impl() {
  (await cookies()).delete(COOKIE);
  redirect("/login");
}

export const loginAs = safe(loginAs__impl);
export const addSelf = safe(addSelf__impl);
export const logout = safe(logout__impl);
