import { redirect } from "next/navigation";
import { all, getSetting } from "@/lib/db";
import { getMe } from "@/lib/server/session";
import { needsSetup, setupCode } from "@/lib/server/accounts";
import { LoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getMe()) redirect("/");
  const { next } = await searchParams;
  const setup = needsSetup();
  if (setup) setupCode(); // writes data/setup-code.txt on the server
  const admins = setup ? all<{ id: string; name: string }>("SELECT id, name FROM users WHERE active = 1 AND is_admin = 1 ORDER BY name") : [];
  return <LoginClient setup={setup} admins={admins} allowSignup={getSetting("allow_self_signup", "1") === "1"} next={next} workspace={getSetting("workspace_name", "Folio")} />;
}
