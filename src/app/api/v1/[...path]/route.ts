// Token-protected REST API for scripts and other office apps.
//   GET  /api/v1/clients
//   GET  /api/v1/tasks?client=&status=&person=
//   GET  /api/v1/entries?from=YYYY-MM-DD&to=YYYY-MM-DD&client=&task=&person=
//   POST /api/v1/entries  { task_id, text, minutes?, type? }   (as the token's owner; same edit rules as the app)
import crypto from "node:crypto";
import { all, get, now, run, uid } from "@/lib/db";
import { taskAccess } from "@/lib/access";
import { logActivity, notify } from "@/lib/activity";
import { indexDoc } from "@/lib/search";
import { TIMEZONE } from "@/lib/config";
import { dayRange, isValidDay } from "@/lib/time";
import { clientTimeline, listTasks } from "@/lib/server/queries";
import type { User } from "@/lib/types";

function auth(req: Request): User | null {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const t = get<{ id: string; user_id: string }>("SELECT id, user_id FROM api_tokens WHERE token_hash = ?", hash);
  if (!t) return null;
  run("UPDATE api_tokens SET last_used_at = ? WHERE id = ?", now(), t.id);
  return get<User>("SELECT * FROM users WHERE id = ? AND active = 1", t.user_id) ?? null;
}

const json = (data: unknown, status = 200) => Response.json(data, { status });

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const me = auth(req);
  if (!me) return json({ error: "Missing or invalid API token" }, 401);
  const [resource] = (await params).path;
  const q = new URL(req.url).searchParams;
  if (resource === "clients") return json(all("SELECT id, name, color, status, contact, created_at FROM clients ORDER BY name"));
  if (resource === "tasks") {
    return json(listTasks({ scope: q.get("person") ? "mine" : "all", userId: me.id, personId: q.get("person") || undefined, clientId: q.get("client") || undefined, status: q.get("status") || undefined, includeDone: true }));
  }
  if (resource === "entries") {
    const f = q.get("from"), t = q.get("to");
    return json(clientTimeline({
      from: f && isValidDay(f) ? dayRange(f, TIMEZONE)[0] : undefined,
      to: t && isValidDay(t) ? dayRange(t, TIMEZONE)[1] : undefined,
      clientId: q.get("client") || undefined, taskId: q.get("task") || undefined, authorId: q.get("person") || undefined, limit: 5000,
    }).map(({ content: _c, ...e }) => e));
  }
  return json({ error: "Unknown resource" }, 404);
}

export async function POST(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const me = auth(req);
  if (!me) return json({ error: "Missing or invalid API token" }, 401);
  const [resource] = (await params).path;
  if (resource !== "entries") return json({ error: "Only POST /api/v1/entries is supported" }, 404);
  let body: { task_id?: string; text?: string; minutes?: number; type?: string };
  try { body = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }
  const text = String(body.text ?? "").trim().slice(0, 100_000);
  if (!body.task_id || !text) return json({ error: "task_id and text are required" }, 400);
  const r = taskAccess(body.task_id, me);
  if (!r) return json({ error: "Task not found" }, 404);
  if (!r.access.edit) return json({ error: "View only — only the task's creator and assignees can add entries" }, 403);
  const type = ["update", "note", "blocker", "feedback"].includes(body.type ?? "") ? body.type! : "update";
  const minutes = body.minutes && body.minutes > 0 ? Math.min(Math.round(body.minutes), 1440) : null;
  const content = JSON.stringify(text.split(/\n/).map((line) => ({ type: "paragraph", content: line })));
  const id = uid();
  const t = now();
  run("INSERT INTO entries (id, task_id, author_id, type, minutes, content, text, created_at) VALUES (?,?,?,?,?,?,?,?)", id, body.task_id, me.id, type, minutes, content, text, t);
  run("UPDATE tasks SET updated_at = ? WHERE id = ?", t, body.task_id);
  const preview = text.replace(/\s+/g, " ").slice(0, 200);
  logActivity(me.id, "entry.created", { taskId: body.task_id, clientId: r.task.client_id, entryId: id, summary: preview, meta: { minutes, type, via: "api" } });
  notify([r.task.created_by, ...r.assignees], me.id, { kind: "entry", targetType: "task", targetId: body.task_id, title: `${me.name} added an entry on “${r.task.title}”`, body: preview });
  const allText = all<{ text: string }>("SELECT text FROM entries WHERE task_id = ? AND deleted_at IS NULL", body.task_id).map((e) => e.text).join("\n");
  indexDoc("task", body.task_id, r.task.title, allText);
  return json({ id, created_at: t }, 201);
}
