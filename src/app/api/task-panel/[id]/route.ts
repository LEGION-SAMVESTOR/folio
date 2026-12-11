import { getMe } from "@/lib/server/session";
import { loadTaskPage } from "@/lib/server/taskpage";
import { recordView } from "@/lib/activity";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getMe();
  if (!me) return Response.json({ error: "Not signed in" }, { status: 401 });
  const { id } = await params;
  const data = loadTaskPage(id, me);
  if (!data) return Response.json({ error: "Task not found" }, { status: 404 });
  if (new URL(req.url).searchParams.has("opened")) recordView("task", id, me.id);
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}
