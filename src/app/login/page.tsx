import { all, getSetting } from "@/lib/db";
import type { User } from "@/lib/types";
import { LoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Who's working?" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const users = all<User>("SELECT * FROM users WHERE active = 1 ORDER BY name COLLATE NOCASE");
  const allowSignup = users.length === 0 || getSetting("allow_self_signup", "1") === "1";
  return <LoginClient users={users} allowSignup={allowSignup} next={next} firstRun={users.length === 0} workspace={getSetting("workspace_name", "Folio")} />;
}
