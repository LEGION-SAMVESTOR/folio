import { getMe } from "@/lib/server/session";
import { reportProblem } from "@/lib/health";

const sent = new Map<string, number[]>();

/** A page that broke in someone's browser tells the Health page. */
export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return new Response(null, { status: 401 });
  const recent = (sent.get(me.id) ?? []).filter((t) => Date.now() - t < 60_000);
  if (recent.length >= 10) return new Response(null, { status: 429 });
  sent.set(me.id, [...recent, Date.now()]);
  const b = (await req.json().catch(() => ({}))) as { message?: string; stack?: string; path?: string; digest?: string };
  // faults that happened on the server are already there under "page"
  if (!b.digest) reportProblem("browser", { message: String(b.message ?? "Unknown problem").slice(0, 300), stack: String(b.stack ?? "").slice(0, 1500) }, `${me.name} on ${String(b.path ?? "").split("?")[0].slice(0, 120)}`);
  return new Response(null, { status: 204 });
}
