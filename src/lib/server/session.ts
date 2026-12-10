import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, userById, verify } from "../auth-core";
import type { User } from "../types";

export async function getMe(): Promise<User | null> {
  const c = await cookies();
  return userById(verify(c.get(COOKIE)?.value));
}

export async function requireMe(): Promise<User> {
  const me = await getMe();
  if (!me) redirect("/login");
  return me;
}

export async function requireAdmin(): Promise<User> {
  const me = await requireMe();
  if (!me.is_admin) throw new Error("Admins only");
  return me;
}
