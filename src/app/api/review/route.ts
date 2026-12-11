import { getMe } from "@/lib/server/session";
import { confirmedAt } from "@/lib/server/review";
import { reviewTasks } from "@/lib/server/reviewtasks";
import { listTasks } from "@/lib/server/queries";
import { TIMEZONE } from "@/lib/config";
import { todayKey } from "@/lib/time";

/** My tasks for the check-in review; ?all=1 = every open task of mine (phone "Add entry"). */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return Response.json({ error: "Not signed in" }, { status: 401 });
  const day = todayKey(TIMEZONE);
  const data = new URL(req.url).searchParams.has("all") ? { tasks: listTasks({ scope: "mine", userId: me.id, kind: "work" }), parked: 0 } : reviewTasks(me.id);
  return Response.json({ day, confirmedAt: confirmedAt(me.id, day), ...data }, { headers: { "cache-control": "no-store" } });
}
