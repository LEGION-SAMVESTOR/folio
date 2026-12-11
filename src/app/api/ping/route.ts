import { getMe } from "@/lib/server/session";
import { markSeen } from "@/lib/health";

/** Sent every minute while Folio is open, so the Health page can show who's online. */
export async function POST() {
  const me = await getMe();
  if (!me) return new Response(null, { status: 401 });
  markSeen(me.id);
  return new Response(null, { status: 204 });
}
