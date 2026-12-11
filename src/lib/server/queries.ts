import "server-only";
import { all, get } from "../db";
import { TIMEZONE } from "../config";
import { dayKey, dayRange } from "../time";
import { atLeast, pageLevel } from "../access";
import type { Activity, Client, Entry, Page, TaskWithMeta, User } from "../types";
import { loadStatuses } from "./workconf";

/** SQL list of status ids of one kind, e.g. kindIn("done") -> ('done') */
export function kindIn(kind: "open" | "done" | "cancelled"): string {
  const ids = loadStatuses().filter((s) => s.kind === kind).map((s) => "'" + s.id.replace(/'/g, "") + "'");
  return "(" + (ids.join(",") || "'__none'") + ")";
}

export function listUsers(includeInactive = false): User[] {
  return all<User>(`SELECT * FROM users ${includeInactive ? "" : "WHERE active = 1"} ORDER BY name COLLATE NOCASE`);
}

export function listClients(includePast = true): (Client & { open_tasks: number; total_tasks: number; minutes: number; last_activity: number | null })[] {
  return all(
    `SELECT c.*,
      (SELECT count(*) FROM tasks t WHERE t.client_id = c.id AND t.deleted_at IS NULL AND t.status NOT IN ${kindIn("done")} AND t.status NOT IN ${kindIn("cancelled")}) AS open_tasks,
      (SELECT count(*) FROM tasks t WHERE t.client_id = c.id AND t.deleted_at IS NULL) AS total_tasks,
      (SELECT coalesce(sum(e.minutes),0) FROM entries e JOIN tasks t ON t.id = e.task_id WHERE t.client_id = c.id AND e.deleted_at IS NULL) AS minutes,
      (SELECT max(at) FROM activity_log a WHERE a.client_id = c.id) AS last_activity
     FROM clients c WHERE c.kind != 'personal' ${includePast ? "" : "AND c.status != 'past'"}
     ORDER BY CASE c.kind WHEN 'client' THEN 0 ELSE 1 END, CASE c.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, c.sort_order, c.name COLLATE NOCASE`,
  );
}

const TASK_SELECT = `
  SELECT t.*, c.name AS client_name, c.color AS client_color, c.code AS client_code, c.kind AS client_kind, c.sort_order AS client_sort,
    (SELECT group_concat(user_id) FROM task_assignees a WHERE a.task_id = t.id) AS assignee_csv,
    (SELECT count(*) FROM entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL) AS entry_count,
    (SELECT coalesce(sum(minutes),0) FROM entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL) AS minutes,
    (SELECT max(created_at) FROM entries e WHERE e.task_id = t.id AND e.deleted_at IS NULL) AS last_entry_at,
    (SELECT json_group_object(v.field_id, v.value) FROM task_values v WHERE v.task_id = t.id) AS fields_json
  FROM tasks t JOIN clients c ON c.id = t.client_id`;

function withAssignees(rows: any[]): TaskWithMeta[] {
  return rows.map(({ assignee_csv, fields_json, ...r }) => ({ ...r, fields: fields_json && fields_json !== "{}" ? JSON.parse(fields_json) : {}, assignees: assignee_csv ? String(assignee_csv).split(",") : [] }));
}

export type TaskFilter = {
  scope?: "mine" | "all" | "created" | "assigned";
  userId: string;
  personId?: string;
  clientId?: string;
  status?: string;
  team?: string;
  /** "personal" = only my personal to-dos; "work" = everything except personal to-dos */
  kind?: "personal" | "work";
  includeDone?: boolean;
  /** only these status ids (e.g. the "Active" filter) */
  statuses?: string[];
  /** leave these status ids out (e.g. Hold) */
  hideStatuses?: string[];
  q?: string;
};

export function listTasks(f: TaskFilter): TaskWithMeta[] {
  const where = ["t.deleted_at IS NULL", "(t.kind != 'personal' OR t.created_by = ?)"];
  const params: any[] = [f.userId];
  if (f.kind === "personal") where.push("t.kind = 'personal'");
  if (f.kind === "work") where.push("t.kind != 'personal'");
  if (f.team) { where.push("t.team = ?"); params.push(f.team); }
  const person = f.personId || f.userId;
  if (f.scope === "mine" || f.personId) {
    where.push("(t.created_by = ? OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = ?))");
    params.push(person, person);
  } else if (f.scope === "created") {
    where.push("t.created_by = ?"); params.push(person);
  } else if (f.scope === "assigned") {
    where.push("EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = ?)"); params.push(person);
  }
  if (f.clientId) { where.push("t.client_id = ?"); params.push(f.clientId); }
  if (f.status) { where.push("t.status = ?"); params.push(f.status); }
  const ids = (a: string[]) => "(" + (a.map((x) => "'" + x.replace(/[^a-z0-9_-]/gi, "") + "'").join(",") || "'__none'") + ")";
  if (f.statuses?.length) where.push(`t.status IN ${ids(f.statuses)}`);
  if (f.hideStatuses?.length) where.push(`t.status NOT IN ${ids(f.hideStatuses)}`);
  // default: not done or cancelled yet, or done today
  if (!f.includeDone && !f.status) {
    const today = dayKey(Date.now(), TIMEZONE);
    where.push(`(t.status NOT IN ${kindIn("done")} AND t.status NOT IN ${kindIn("cancelled")}
      OR t.status IN ${kindIn("done")} AND (t.done_date = ? OR coalesce(t.completed_at, 0) >= ?))`);
    params.push(today, dayRange(today, TIMEZONE)[0]);
  }
  if (f.q) { where.push("(t.title LIKE ? OR c.name LIKE ? OR c.code LIKE ? OR t.pending LIKE ?)"); params.push(`%${f.q}%`, `%${f.q}%`, f.q, `%${f.q}%`); }
  const rows = all(
    `${TASK_SELECT} WHERE ${where.join(" AND ")}
     ORDER BY CASE WHEN t.status IN ${kindIn("cancelled")} THEN 2 WHEN t.status IN ${kindIn("done")} THEN 1 ELSE 0 END,
       CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date,
       CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
       t.updated_at DESC`,
    ...params,
  );
  return withAssignees(rows);
}

export function getTaskWithMeta(id: string): TaskWithMeta | null {
  const r = all(`${TASK_SELECT} WHERE t.id = ? AND t.deleted_at IS NULL`, id);
  return withAssignees(r)[0] ?? null;
}

export function listEntries(taskId: string, includeDeleted: boolean): (Entry & { revisions: number })[] {
  return all(
    `SELECT e.*, (SELECT count(*) FROM entry_revisions r WHERE r.entry_id = e.id) AS revisions
     FROM entries e WHERE e.task_id = ? ${includeDeleted ? "" : "AND e.deleted_at IS NULL"} ORDER BY e.created_at DESC`,
    taskId,
  );
}

export type TimelineEntry = Entry & {
  task_title: string; task_number: number; client_id: string; client_name: string; client_color: string;
  client_code: string | null; client_kind: string; task_team: string | null; task_status: string; task_pending: string; task_kind: string;
};

export function clientTimeline(o: { clientId?: string; authorId?: string; from?: number; to?: number; type?: string; taskId?: string; limit?: number; viewerId?: string; team?: string }): TimelineEntry[] {
  const where = ["e.deleted_at IS NULL", "t.deleted_at IS NULL", "(t.kind != 'personal' OR t.created_by = ?)"];
  const p: any[] = [o.viewerId ?? ""];
  if (o.team) { where.push("t.team = ?"); p.push(o.team); }
  if (o.clientId) { where.push("t.client_id = ?"); p.push(o.clientId); }
  if (o.authorId) { where.push("e.author_id = ?"); p.push(o.authorId); }
  if (o.taskId) { where.push("e.task_id = ?"); p.push(o.taskId); }
  if (o.type) { where.push("e.type = ?"); p.push(o.type); }
  if (o.from) { where.push("e.created_at >= ?"); p.push(o.from); }
  if (o.to) { where.push("e.created_at < ?"); p.push(o.to); }
  return all(
    `SELECT e.*, t.title AS task_title, t.number AS task_number, t.client_id, c.name AS client_name, c.color AS client_color,
       c.code AS client_code, c.kind AS client_kind, t.team AS task_team, t.status AS task_status, t.pending AS task_pending, t.kind AS task_kind
     FROM entries e JOIN tasks t ON t.id = e.task_id JOIN clients c ON c.id = t.client_id
     WHERE ${where.join(" AND ")} ORDER BY e.created_at DESC LIMIT ?`,
    ...p, o.limit ?? 2000,
  );
}

export type ActivityRow = Activity & { client_name: string | null; client_color: string | null; task_title: string | null; task_number: number | null; page_title: string | null; page_icon: string | null };

export function activityRange(o: { from: number; to: number; userId?: string; clientId?: string; limit?: number }): ActivityRow[] {
  const where = ["a.at >= ?", "a.at < ?"];
  const p: any[] = [o.from, o.to];
  if (o.userId) { where.push("a.user_id = ?"); p.push(o.userId); }
  if (o.clientId) { where.push("a.client_id = ?"); p.push(o.clientId); }
  return all(
    `SELECT a.*, c.name AS client_name, c.color AS client_color, t.title AS task_title, t.number AS task_number, pg.title AS page_title, pg.icon AS page_icon
     FROM activity_log a
     LEFT JOIN clients c ON c.id = a.client_id
     LEFT JOIN tasks t ON t.id = a.task_id
     LEFT JOIN pages pg ON pg.id = a.page_id
     WHERE ${where.join(" AND ")} ORDER BY a.at ASC LIMIT ?`,
    ...p, o.limit ?? 5000,
  );
}

export function dayData(day: string, o: { userId?: string; clientId?: string; viewerId?: string; team?: string }) {
  const [from, to] = dayRange(day, TIMEZONE);
  const activity = activityRange({ from, to, userId: o.userId, clientId: o.clientId });
  const entries = clientTimeline({ from, to, authorId: o.userId, clientId: o.clientId, viewerId: o.viewerId, team: o.team });
  return { from, to, activity, entries };
}

/** count of activity per local day for a range, optionally per user */
export function activityHeat(from: number, to: number, userId?: string): Record<string, number> {
  const rows = all<{ at: number }>(
    `SELECT at FROM activity_log WHERE at >= ? AND at < ? ${userId ? "AND user_id = ?" : ""} AND action NOT IN ('task.viewed')`,
    ...(userId ? [from, to, userId] : [from, to]),
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = dayKey(r.at, TIMEZONE);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

export function minutesByDay(from: number, to: number, userId?: string): Record<string, number> {
  const rows = all<{ created_at: number; minutes: number }>(
    `SELECT created_at, minutes FROM entries e WHERE deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id = e.task_id AND t.kind = 'personal') AND minutes > 0 AND created_at >= ? AND created_at < ? ${userId ? "AND author_id = ?" : ""}`,
    ...(userId ? [from, to, userId] : [from, to]),
  );
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = dayKey(r.created_at, TIMEZONE);
    out[k] = (out[k] ?? 0) + r.minutes;
  }
  return out;
}

// ---------- pages ----------

export type TreePage = Pick<Page, "id" | "parent_id" | "kind" | "title" | "icon" | "visibility" | "owner_id" | "position">;

export function sidebarPages(user: User): TreePage[] {
  const rows = all<TreePage & { created_by: string }>(
    `SELECT id, parent_id, kind, title, icon, visibility, owner_id, position, created_by FROM pages
     WHERE trashed_at IS NULL AND kind NOT IN ('row', 'note') ORDER BY position, created_at`,
  );
  // Filter by access: roots decide visibility; children inherit unless restricted
  return rows.filter((p) => atLeast(pageLevel(p.id, user), "view"));
}

export function getPage(id: string): Page | undefined {
  return get<Page>("SELECT * FROM pages WHERE id = ?", id);
}

export function breadcrumbs(id: string): Pick<Page, "id" | "title" | "icon" | "kind">[] {
  const out: Pick<Page, "id" | "title" | "icon" | "kind">[] = [];
  let cur = get<Page>("SELECT id, parent_id, title, icon, kind FROM pages WHERE id = ?", id);
  let guard = 0;
  while (cur && guard++ < 50) {
    out.unshift({ id: cur.id, title: cur.title, icon: cur.icon, kind: cur.kind });
    cur = cur.parent_id ? get<Page>("SELECT id, parent_id, title, icon, kind FROM pages WHERE id = ?", cur.parent_id) : undefined;
  }
  return out;
}

export function unreadCount(userId: string): number {
  return get<{ n: number }>("SELECT count(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", userId)?.n ?? 0;
}

export function favorites(userId: string) {
  return all<{ target_type: string; target_id: string; title: string | null; icon: string | null; client_color: string | null }>(
    `SELECT f.target_type, f.target_id,
       CASE f.target_type WHEN 'page' THEN p.title WHEN 'task' THEN t.title WHEN 'client' THEN c.name END AS title,
       CASE f.target_type WHEN 'page' THEN p.icon ELSE NULL END AS icon,
       CASE f.target_type WHEN 'client' THEN c.color WHEN 'task' THEN tc.color ELSE NULL END AS client_color
     FROM favorites f
     LEFT JOIN pages p ON f.target_type = 'page' AND p.id = f.target_id AND p.trashed_at IS NULL
     LEFT JOIN tasks t ON f.target_type = 'task' AND t.id = f.target_id AND t.deleted_at IS NULL
     LEFT JOIN clients tc ON tc.id = t.client_id
     LEFT JOIN clients c ON f.target_type = 'client' AND c.id = f.target_id
     WHERE f.user_id = ? ORDER BY f.position`,
    userId,
  ).filter((f) => f.title !== null);
}

export function isFavorite(userId: string, type: string, id: string) {
  return !!get("SELECT 1 FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?", userId, type, id);
}

export function viewInfo(type: string, id: string) {
  const count = get<{ count: number }>("SELECT count FROM view_counts WHERE target_type = ? AND target_id = ?", type, id)?.count ?? 0;
  const recent = all<{ user_id: string; at: number }>("SELECT user_id, at FROM views_log WHERE target_type = ? AND target_id = ? ORDER BY at DESC LIMIT 8", type, id);
  return { count, recent };
}

export function activeAnnouncements() {
  return all<{ id: string; body: string; created_by: string; created_at: number }>("SELECT * FROM announcements WHERE active = 1 ORDER BY created_at DESC");
}
