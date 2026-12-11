import { redirect } from "next/navigation";
import { getSetting } from "@/lib/db";
import { getMe } from "@/lib/server/session";
import { mainAdmin, needsSetup, setupCode } from "@/lib/server/accounts";
import { LoginClient } from "./LoginClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getMe()) redirect("/");
  const { next } = await searchParams;
  const setup = needsSetup();
  if (setup) setupCode(); // writes data/setup-code.txt on the server
  return <LoginClient setup={setup} admin={setup ? mainAdmin()?.name : undefined} allowSignup={getSetting("allow_self_signup", "1") === "1"} next={next} workspace={getSetting("workspace_name", "Folio")} />;
}
