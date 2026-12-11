import { get } from "@/lib/db";
import { requireMe } from "@/lib/server/session";
import { PasswordClient } from "./PasswordClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Change password" };

export default async function PasswordPage() {
  const me = await requireMe();
  const a = get<{ login_id: string; must_change: number }>("SELECT login_id, must_change FROM accounts WHERE user_id = ?", me.id)!;
  return <PasswordClient loginId={a.login_id} forced={!!a.must_change} />;
}
