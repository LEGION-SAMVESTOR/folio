"use server";
import { undoable } from "@/lib/undoable";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { all, get, now, run, tx, uid } from "@/lib/db";
import { canDeleteEntry, canEditEntry, taskAccess, taskAssignees } from "@/lib/access";
import { logActivity, notify } from "@/lib/activity";
import { record } from "@/lib/changes";
import { indexDoc, unindex } from "@/lib/search";
import { addDays, todayKey } from "@/lib/time";
import { TIMEZONE } from "@/lib/config";
import { runRules } from "@/lib/server/automations";
import { isTeam, loadStatuses } from "@/lib/server/workconf";
import { PARKED_STATUSES, doneDateFor, statusDef, statusesFor } from "@/lib/workcfg";
import { PALETTE, type BulkPatch, type Client, type Entry, type Task } from "@/lib/types";

const refresh = () => revalidatePath("/", "layout");
const clean = (s: unknown, max = 500) => String(s ?? "").trim().slice(0, max);

// ---------------- clients ----------------

async function createClient__impl(input: { name: string; color?: string; contact?: string; notes?: string; status?: string; code?: string; kind?: "client" | "internal" }) {
  const me = await requireMe();
  const name = clean(input.name, 120);
  if (!name) throw new Error("Client name is required");
  const id = uid();
  const t = now();
  const n = get<{ n: number }>("SELECT count(*) AS n FROM clients")?.n ?? 0;
  const kind = input.kind === "internal" ? "internal" : "client";
  if (kind === "internal" && !me.is_admin) throw new Error("Only admins can add internal workspaces");
  const code = normCode(input.code);
  if (code && get("SELECT 1 FROM clients WHERE upper(code) = ?", code)) throw new Error(`Code ${code} is already used`);
  run(
    "INSERT INTO clients (id, name, color, contact, notes, status, code, kind, sort_order, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    id, name, input.color || PALETTE[n % PALETTE.length], clean(input.contact, 1000), clean(input.notes, 5000), input.status || "active",
    code, kind, kind === "internal" ? 930 : 100, me.id, t, t,
  );
  indexDoc("client", id, name, `${input.contact ?? ""}\n${input.notes ?? ""}`);
  logActivity(me.id, "client.created", { clientId: id, summary: name });
  refresh();
  return id;
}

async function updateClient__impl(id: string, patch: Partial<Pick<Client, "name" | "color" | "contact" | "notes" | "status" | "logo" | "code" | "sort_order">>) {
  const me = await requireMe();
  const c = get<Client>("SELECT * FROM clients WHERE id = ?", id);
  if (!c || c.kind === "personal") throw new Error("Client not found");
  if (c.kind === "internal" && !me.is_admin) throw new Error("Only admins can change internal workspaces");
  const next = { ...c, ...patch };
  if (patch.code !== undefined) {
    next.code = normCode(patch.code);
    if (next.code && get("SELECT 1 FROM clients WHERE upper(code) = ? AND id != ?", next.code, id)) throw new Error(`Code ${next.code} is already used`);
  }
  next.name = clean(next.name, 120) || c.name;
  run("UPDATE clients SET name = ?, color = ?, contact = ?, notes = ?, status = ?, logo = ?, code = ?, sort_order = ?, updated_at = ? WHERE id = ?",
    next.name, next.color, clean(next.contact, 1000), clean(next.notes, 5000), next.status, next.logo, next.code, Number(next.sort_order) || 100, now(), id);
  indexDoc("client", id, next.name, `${next.contact}\n${next.notes}`);
  for (const k of ["name", "color", "contact", "notes", "status", "logo", "code", "sort_order"] as const) if (patch[k] !== undefined) record(me.id, "client", id, k, c[k], get<Client>("SELECT * FROM clients WHERE id = ?", id)![k]);
  const changed = Object.keys(patch).filter((k) => (patch as any)[k] !== (c as any)[k]);
  if (changed.length) logActivity(me.id, "client.updated", { clientId: id, summary: next.name, meta: { fields: changed, status: patch.status } });
  refresh();
}

// ---------------- tasks ----------------

async function createTask__impl(input: {
  clientId: string; title: string; assignees?: string[]; dueDate?: string | null; priority?: string; status?: string; tags?: string[]; recurrence?: string | null;
  team?: string | null; pending?: string; images?: number | null; startDate?: string | null; kind?: "task" | "conversion" | "personal"; personal?: boolean; templateId?: string;
}) {
  const me = await requireMe();
  const title = clean(input.title, 300);
  if (!title) throw new Error("Task title is required");
  const personal = input.personal || input.kind === "personal" || input.clientId === "personal";
  const client = get<Client>("SELECT * FROM clients WHERE id = ?", personal ? "personal" : input.clientId);
  if (!client) throw new Error("Pick a client or workspace");
  const id = uid();
  const t = now();
  const today = todayKey(TIMEZONE);
  const team = !personal && isTeam(input.team) ? input.team : null;
  const statuses = loadStatuses();
  const allowed = statusesFor(statuses, team);
  const status = input.status && allowed.some((s) => s.id === input.status) ? input.status : allowed[0]?.id ?? "to_be_started";
  const doneDate = doneDateFor(statuses, status, today, { status: "", done_date: null });
  const kind = personal ? "personal" : input.kind === "conversion" ? "conversion" : "task";
  const assignees = personal ? [me.id] : [...new Set((input.assignees ?? []).filter(Boolean))];
  tx(() => {
    const number = (get<{ n: number }>("SELECT coalesce(max(number),0) AS n FROM tasks")?.n ?? 0) + 1;
    run(
      `INSERT INTO tasks (id, number, client_id, title, status, priority, due_date, tags, recurrence, created_by, created_at, updated_at, completed_at,
         team, kind, pending, images, start_date, done_date, status_changed_at, template_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, number, client.id, title, status, input.priority || "medium", input.dueDate || null,
      JSON.stringify(input.tags ?? []), input.recurrence || null, me.id, t, t, statusDef(statuses, status).kind === "done" ? t : null,
      team, kind, clean(input.pending, 500), imagesCount(input.images), input.startDate || today, doneDate, t, input.templateId ?? null,
    );
    for (const a of assignees) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, a);
    if (!personal) logActivity(me.id, "task.created", { taskId: id, clientId: client.id, summary: title, meta: { team } });
    record(me.id, "task", id, "created", false, true);
  });
  if (!personal) indexDoc("task", id, title, `${client.code ?? ""} ${client.name}`);
  notify(assignees, me.id, { kind: "assigned", targetType: "task", targetId: id, title: `${me.name} assigned you: ${title}`, body: client.name });
  if (!personal) runRules([{ on: "created" }, { on: "status", status }], id, me.id);
  refresh();
  return id;
}

/** A task with the same name for the same client that is on Hold, Paused or Cancelled (making it again opens this one). */
async function findParkedTask__impl(clientId: string, title: string) {
  await requireMe();
  const name = clean(title, 300).toLowerCase();
  if (!clientId || !name) return null;
  const statuses = loadStatuses();
  const rows = all<{ id: string; title: string; status: string; updated_at: number }>(
    "SELECT id, title, status, updated_at FROM tasks WHERE client_id = ? AND deleted_at IS NULL AND kind != 'personal' AND lower(trim(title)) = ? ORDER BY updated_at DESC",
    clientId, name);
  const hit = rows.find((r) => PARKED_STATUSES.includes(r.status) || statusDef(statuses, r.status).kind === "cancelled");
  return hit ? { id: hit.id, title: hit.title, status: statusDef(statuses, hit.status).label } : null;
}

function normCode(v: unknown): string | null {
  const c = String(v ?? "").trim().toUpperCase().replace(/[^A-Z0-9&_-]/g, "").slice(0, 8);
  return c || null;
}
function imagesCount(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 100000) : null;
}

function mustEdit(taskId: string, me: { id: string; is_admin: number }, needManage = false) {
  const r = taskAccess(taskId, me);
  if (!r) throw new Error("Task not found");
  if (needManage ? !r.access.manage : !r.access.edit) {
    throw new Error(needManage ? "Only the task's creator or an admin can do that" : "View only — only the creator and assignees can edit this task");
  }
  return r;
}

async function updateTask__impl(id: string, patch: Partial<{
  title: string; status: string; priority: string; due_date: string | null; tags: string[]; recurrence: string | null; client_id: string;
  team: string | null; pending: string; images: number | null; start_date: string | null;
}>) {
  const me = await requireMe();
  const { task, assignees } = mustEdit(id, me, patch.client_id !== undefined);
  const t = now();
  const sets: string[] = [];
  const params: any[] = [];
  const changes: Record<string, [unknown, unknown]> = {};
  const set = (col: keyof Task, val: any) => {
    if ((task as any)[col] === val) return;
    sets.push(`${col} = ?`); params.push(val); changes[col] = [(task as any)[col], val];
  };
  if (patch.title !== undefined) set("title", clean(patch.title, 300) || task.title);
  const statuses = loadStatuses();
  const team = patch.team !== undefined ? (isTeam(patch.team) ? patch.team : null) : task.team;
  if (task.kind === "personal" && patch.team) throw new Error("Personal to-dos don't belong to a team");
  if (patch.team !== undefined) set("team", team);
  let nextStatus = patch.status ?? task.status;
  // changing team may make the current status unavailable: fall back to the team's first status
  if (!statusesFor(statuses, team).some((s) => s.id === nextStatus)) {
    if (patch.status !== undefined) throw new Error("That status isn't used by this team");
    nextStatus = statusesFor(statuses, team)[0]?.id ?? task.status;
  }
  if (nextStatus !== task.status) {
    set("status", nextStatus);
    set("status_changed_at", t);
    set("completed_at", statusDef(statuses, nextStatus).kind === "done" ? t : null);
    set("done_date", doneDateFor(statuses, nextStatus, todayKey(TIMEZONE), task));
  }
  if (patch.pending !== undefined) set("pending", clean(patch.pending, 500));
  if (patch.images !== undefined) set("images", imagesCount(patch.images));
  if (patch.start_date !== undefined) set("start_date", patch.start_date || null);
  if (patch.priority !== undefined) set("priority", patch.priority);
  // a "waiting on confirmation" status removes the deadline; a deadline sent along with it still wins
  const clears = nextStatus !== task.status && !!statusDef(statuses, nextStatus).clearsDeadline;
  if (patch.due_date !== undefined) set("due_date", patch.due_date || null);
  else if (clears) set("due_date", null);
  if (patch.tags !== undefined) set("tags", JSON.stringify(patch.tags.map((x) => clean(x, 40)).filter(Boolean)));
  if (patch.recurrence !== undefined) set("recurrence", patch.recurrence || null);
  if (patch.client_id !== undefined) {
    if (!get("SELECT 1 FROM clients WHERE id = ?", patch.client_id)) throw new Error("Client not found");
    set("client_id", patch.client_id);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?"); params.push(t);
  run(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`, ...params, id);
  for (const [k, [a, b]] of Object.entries(changes)) record(me.id, "task", id, k, a, b);

  const title = (changes.title?.[1] as string) ?? task.title;
  const clientId = (changes.client_id?.[1] as string) ?? task.client_id;
  const personal = task.kind === "personal";
  if (changes.status) {
    const to = statusDef(statuses, nextStatus);
    if (!personal) {
      logActivity(me.id, to.kind === "done" ? "task.completed" : "task.status", {
        taskId: id, clientId, summary: title, meta: { from: changes.status[0], to: changes.status[1], team },
      });
      notify([task.created_by, ...assignees], me.id, { kind: "status", targetType: "task", targetId: id, title: `${me.name} moved “${title}” to ${to.label}` });
    }
    if (to.kind === "done" && task.recurrence) spawnNextRecurrence({ ...task, title, client_id: clientId }, assignees, me.id);
  }
  const other = Object.keys(changes).filter((k) => !["status", "completed_at", "done_date", "status_changed_at"].includes(k));
  if (other.length && !personal) logActivity(me.id, "task.updated", { taskId: id, clientId, summary: title, meta: { changes: Object.fromEntries(other.map((k) => [k, changes[k]])) } });
  if (changes.title) indexDoc("task", id, title, "");
  if (changes.status && !personal) runRules([{ on: "status", status: nextStatus }], id, me.id);
  refresh();
}

/** Same change on several tasks. Each follows the normal edit rules; the ones that can't change are reported back. */
async function bulkUpdate__impl(ids: string[], patch: BulkPatch): Promise<{ done: number; failed: string[] }> {
  await requireMe();
  let done = 0;
  const failed: string[] = [];
  for (const id of [...new Set(ids)].slice(0, 200)) {
    try {
      if (patch.status !== undefined) await updateTask__impl(id, { status: patch.status });
      if (patch.due_date !== undefined) await updateTask__impl(id, { due_date: patch.due_date });
      if (patch.addAssignee) await setAssignees__impl(id, [...taskAssignees(id), patch.addAssignee]);
      if (patch.removeAssignee) await setAssignees__impl(id, taskAssignees(id).filter((u) => u !== patch.removeAssignee));
      done++;
    } catch (e) {
      failed.push(`${get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", id)?.title ?? "Task"} (${(e as Error).message})`);
    }
  }
  return { done, failed };
}

function spawnNextRecurrence(task: Task, assignees: string[], actorId: string) {
  const base = task.due_date ?? new Date().toISOString().slice(0, 10);
  let due = base;
  if (task.recurrence === "daily") due = addDays(base, 1);
  else if (task.recurrence === "weekly") due = addDays(base, 7);
  else if (task.recurrence === "monthly") {
    const [y, m, d] = base.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m, Math.min(d, 28)));
    due = dt.toISOString().slice(0, 10);
  } else return;
  const id = uid();
  const t = now();
  const number = (get<{ n: number }>("SELECT coalesce(max(number),0) AS n FROM tasks")?.n ?? 0) + 1;
  run(
    `INSERT INTO tasks (id, number, client_id, title, status, priority, due_date, tags, recurrence, created_by, created_at, updated_at, team, kind, start_date, status_changed_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, number, task.client_id, task.title, statusesFor(loadStatuses(), task.team)[0]?.id ?? "to_be_started", task.priority, due, task.tags, task.recurrence,
    task.created_by, t, t, task.team, task.kind, due, t,
  );
  for (const a of assignees) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, a);
  copyFields(task.id, id);
  record(actorId, "task", id, "created", false, true); // undoing "done" takes the next one away again
  logActivity(actorId, "task.created", { taskId: id, clientId: task.client_id, summary: task.title, meta: { recurring: true } });
}

const copyFields = (from: string, to: string) => run("INSERT OR IGNORE INTO task_values (task_id, field_id, value) SELECT ?, field_id, value FROM task_values WHERE task_id = ?", to, from);

async function setAssignees__impl(id: string, userIds: string[]) {
  const me = await requireMe();
  const { task, assignees } = mustEdit(id, me, true);
  const next = [...new Set(userIds.filter((u) => get("SELECT 1 FROM users WHERE id = ?", u)))];
  const added = next.filter((u) => !assignees.includes(u));
  const removed = assignees.filter((u) => !next.includes(u));
  if (!added.length && !removed.length) return;
  tx(() => {
    run("DELETE FROM task_assignees WHERE task_id = ?", id);
    for (const u of next) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, u);
    run("UPDATE tasks SET updated_at = ? WHERE id = ?", now(), id);
  });
  record(me.id, "task", id, "assignees", [...assignees].sort(), [...next].sort());
  logActivity(me.id, "task.assigned", { taskId: id, clientId: task.client_id, summary: task.title, meta: { added, removed } });
  notify(added, me.id, { kind: "assigned", targetType: "task", targetId: id, title: `${me.name} assigned you: ${task.title}` });
  refresh();
}

async function deleteTask__impl(id: string) {
  const me = await requireMe();
  const { task } = mustEdit(id, me, true);
  run("UPDATE tasks SET deleted_at = ? WHERE id = ?", now(), id);
  unindex("task", id);
  record(me.id, "task", id, "trashed", false, true);
  logActivity(me.id, "task.deleted", { taskId: id, clientId: task.client_id, summary: task.title });
  refresh();
}

async function restoreTask__impl(id: string) {
  const me = await requireMe();
  const task = get<Task>("SELECT * FROM tasks WHERE id = ?", id);
  if (!task || !task.deleted_at) throw new Error("Task not found in trash");
  if (task.created_by !== me.id && !me.is_admin) throw new Error("Only the task's creator can restore it");
  run("UPDATE tasks SET deleted_at = NULL WHERE id = ?", id);
  record(me.id, "task", id, "trashed", true, false);
  if (task.kind !== "personal") reindexTask(id);
  logActivity(me.id, "task.restored", { taskId: id, clientId: task.client_id, summary: task.title });
  refresh();
}

async function duplicateTask__impl(id: string) {
  const me = await requireMe();
  const r = taskAccess(id, me);
  if (!r) throw new Error("Task not found");
  const copy = await createTask({
    clientId: r.task.client_id, title: `${r.task.title} (copy)`, assignees: r.assignees, priority: r.task.priority,
    dueDate: r.task.due_date, tags: JSON.parse(r.task.tags || "[]"), team: r.task.team, kind: r.task.kind as "task", pending: r.task.pending, images: r.task.images,
  });
  if (typeof copy === "string") copyFields(id, copy);
  return copy;
}

// ---------------- entries ----------------

type EntryInput = { content: string; text: string; type?: string; minutes?: number | null; images?: string[] };

/** Keep only images that were really uploaded here (data/uploads), max 20 per entry. */
function entryImages(list: string[] | undefined): string {
  const names = [...new Set((list ?? []).map(String))].slice(0, 20);
  const ok = names.filter((n) => /^[a-z0-9]+\.[a-z0-9]+$/i.test(n) && get("SELECT 1 FROM uploads WHERE file_name = ? AND mime LIKE 'image/%'", n));
  return JSON.stringify(ok);
}

function entryPreview(text: string) {
  const s = text.replace(/\s+/g, " ").trim();
  return s.length > 160 ? s.slice(0, 157) + "…" : s;
}

async function addEntry__impl(taskId: string, input: EntryInput) {
  const me = await requireMe();
  const { task, assignees } = mustEdit(taskId, me);
  const text = clean(input.text, 100_000);
  const images = entryImages(input.images);
  if (!text && images === "[]" && !/"type":"(image|file|video|audio|table)"/.test(input.content)) throw new Error("Entry is empty");
  JSON.parse(input.content); // validate
  const id = uid();
  const t = now();
  const minutes = input.minutes && input.minutes > 0 ? Math.min(Math.round(input.minutes), 24 * 60) : null;
  run(
    "INSERT INTO entries (id, task_id, author_id, type, minutes, content, text, created_at, images) VALUES (?,?,?,?,?,?,?,?,?)",
    id, taskId, me.id, input.type || "update", minutes, input.content, text, t, images,
  );
  run("UPDATE tasks SET updated_at = ? WHERE id = ?", t, taskId);
  if (task.status === "to_be_started" && statusesFor(loadStatuses(), task.team).some((s) => s.id === "in_progress")) {
    run("UPDATE tasks SET status = 'in_progress', status_changed_at = ? WHERE id = ?", t, taskId);
    record(me.id, "task", taskId, "status", task.status, "in_progress");
    record(me.id, "task", taskId, "status_changed_at", task.status_changed_at, t);
    if (task.kind !== "personal") logActivity(me.id, "task.status", { taskId, clientId: task.client_id, summary: task.title, meta: { from: "to_be_started", to: "in_progress", auto: true } });
    runRules([{ on: "status", status: "in_progress" }], taskId, me.id);
  }
  logActivity(me.id, "entry.created", { taskId, clientId: task.client_id, entryId: id, summary: entryPreview(text), meta: { minutes, type: input.type || "update", images: JSON.parse(images).length } });
  notify([task.created_by, ...assignees], me.id, { kind: "entry", targetType: "task", targetId: taskId, title: `${me.name} added an entry on “${task.title}”`, body: entryPreview(text) });
  mentionNotify(input.content, me, "task", taskId, task.title);
  reindexTask(taskId);
  refresh();
  return id;
}

async function editEntry__impl(entryId: string, input: EntryInput) {
  const me = await requireMe();
  const e = get<Entry>("SELECT * FROM entries WHERE id = ?", entryId);
  if (!e) throw new Error("Entry not found");
  const r = taskAccess(e.task_id, me);
  if (!r || !canEditEntry(e, r.access, me)) throw new Error("Only the author can edit this entry");
  JSON.parse(input.content);
  const text = clean(input.text, 100_000);
  const minutes = input.minutes && input.minutes > 0 ? Math.min(Math.round(input.minutes), 24 * 60) : null;
  const images = input.images ? entryImages(input.images) : e.images;
  if (e.content === input.content && e.type === (input.type || e.type) && e.minutes === minutes && e.images === images) return;
  const t = now();
  tx(() => {
    run("INSERT INTO entry_revisions (entry_id, content, text, type, minutes, replaced_at, replaced_by) VALUES (?,?,?,?,?,?,?)",
      e.id, e.content, e.text, e.type, e.minutes, t, me.id);
    run("UPDATE entries SET content = ?, text = ?, type = ?, minutes = ?, images = ?, edited_at = ? WHERE id = ?",
      input.content, text, input.type || e.type, minutes, images, t, e.id);
  });
  logActivity(me.id, "entry.edited", { taskId: e.task_id, clientId: r.task.client_id, entryId, summary: entryPreview(text) });
  reindexTask(e.task_id);
  refresh();
}

async function deleteEntry__impl(entryId: string) {
  const me = await requireMe();
  const e = get<Entry>("SELECT * FROM entries WHERE id = ?", entryId);
  if (!e) throw new Error("Entry not found");
  const r = taskAccess(e.task_id, me);
  if (!r || !canDeleteEntry(e, r.access, me)) throw new Error("Only the author or the task creator can remove this entry");
  run("UPDATE entries SET deleted_at = ?, deleted_by = ? WHERE id = ?", now(), me.id, entryId);
  record(me.id, "entry", entryId, "trashed", false, true);
  logActivity(me.id, "entry.deleted", { taskId: e.task_id, clientId: r.task.client_id, entryId, summary: entryPreview(e.text) });
  reindexTask(e.task_id);
  refresh();
}

async function restoreEntry__impl(entryId: string) {
  const me = await requireMe();
  const e = get<Entry>("SELECT * FROM entries WHERE id = ?", entryId);
  if (!e || !e.deleted_at) return;
  const r = taskAccess(e.task_id, me);
  if (!r || !(e.author_id === me.id || r.access.manage)) throw new Error("Not allowed");
  run("UPDATE entries SET deleted_at = NULL, deleted_by = NULL WHERE id = ?", entryId);
  record(me.id, "entry", entryId, "trashed", true, false);
  logActivity(me.id, "entry.restored", { taskId: e.task_id, clientId: r.task.client_id, entryId, summary: entryPreview(e.text) });
  reindexTask(e.task_id);
  refresh();
}

async function entryRevisions__impl(entryId: string) {
  const me = await requireMe();
  const e = get<Entry>("SELECT * FROM entries WHERE id = ?", entryId);
  if (!e) return [];
  if (!taskAccess(e.task_id, me)) return [];
  return all<{ id: number; content: string; text: string; type: string; minutes: number | null; replaced_at: number; replaced_by: string }>(
    "SELECT * FROM entry_revisions WHERE entry_id = ? ORDER BY replaced_at DESC", entryId);
}

function reindexTask(taskId: string) {
  const t = get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", taskId);
  if (!t) return;
  const body = get<{ text: string }>("SELECT text FROM docs WHERE name = ?", `task:${taskId}`)?.text ?? "";
  const entries = all<{ text: string }>("SELECT text FROM entries WHERE task_id = ? AND deleted_at IS NULL", taskId).map((e) => e.text).join("\n");
  indexDoc("task", taskId, t.title, `${body}\n${entries}`);
}

/** Notify users @mentioned inside BlockNote JSON content. */
function mentionNotify(contentJson: string, me: { id: string; name: string }, targetType: string, targetId: string, title: string) {
  const ids = [...contentJson.matchAll(/"userId":"([a-z0-9]+)"/g)].map((m) => m[1]);
  if (ids.length) notify(ids, me.id, { kind: "mention", targetType, targetId, title: `${me.name} mentioned you in “${title}”` });
}

async function taskAssigneesOf__impl(taskId: string) {
  await requireMe();
  return taskAssignees(taskId);
}

export const createClient = undoable(createClient__impl);
export const updateClient = undoable(updateClient__impl);
export const createTask = undoable(createTask__impl);
export const findParkedTask = undoable(findParkedTask__impl);
export const updateTask = undoable(updateTask__impl);
export const bulkUpdate = undoable(bulkUpdate__impl);
export const setAssignees = undoable(setAssignees__impl);
export const deleteTask = undoable(deleteTask__impl);
export const restoreTask = undoable(restoreTask__impl);
export const duplicateTask = undoable(duplicateTask__impl);
export const addEntry = undoable(addEntry__impl);
export const editEntry = undoable(editEntry__impl);
export const deleteEntry = undoable(deleteEntry__impl);
export const restoreEntry = undoable(restoreEntry__impl);
export const entryRevisions = undoable(entryRevisions__impl);
export const taskAssigneesOf = undoable(taskAssigneesOf__impl);
