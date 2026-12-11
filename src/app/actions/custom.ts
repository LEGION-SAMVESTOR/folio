"use server";
// The parts of Folio the office shapes itself: task fields, client info, project templates, saved views, automations.
import { revalidatePath } from "next/cache";
import { undoable } from "@/lib/undoable";
import { isActionError } from "@/lib/safe-action";
import { requireAdmin, requireMe } from "@/lib/server/session";
import { get, now, run, tx, uid } from "@/lib/db";
import { taskAccess } from "@/lib/access";
import { logActivity, notify } from "@/lib/activity";
import { record, recordRemoved } from "@/lib/changes";
import { addDays, isValidDay } from "@/lib/time";
import { FIELD_TYPES, cleanValue } from "@/lib/taskfields";
import { taskFields } from "@/lib/server/taskfields";
import { readInfo, type ClientInfo } from "@/lib/clientinfo";
import { cleanRule, type Rule } from "@/lib/automation";
import { skipAlreadyOverdue } from "@/lib/server/automations";
import { cleanTasks, taskTitle, type TemplateTask } from "@/lib/projecttemplates";
import { viewHref } from "@/lib/savedviews";
import { isTeam } from "@/lib/server/workconf";
import type { Client } from "@/lib/types";
import { createTask } from "./work";

const refresh = () => revalidatePath("/", "layout");
const clean = (s: unknown, max = 200) => String(s ?? "").trim().slice(0, max);

// ---------------- task fields ----------------

async function saveTaskField__impl(f: { id?: string; name: string; type: string; options?: string[]; in_list?: boolean }) {
  await requireAdmin();
  const name = clean(f.name, 40);
  if (!name) throw new Error("Give the field a name");
  if (taskFields().some((x) => x.id !== f.id && x.name.toLowerCase() === name.toLowerCase())) throw new Error(`There's already a field called ${name}`);
  const options = [...new Set((f.options ?? []).map((o) => clean(o, 60)).filter(Boolean))].slice(0, 50);
  const type = f.id ? taskFields(true).find((x) => x.id === f.id)?.type : f.type;
  if (!FIELD_TYPES.some((t) => t.id === type)) throw new Error(f.id ? "That field no longer exists" : "Pick what kind of field it is");
  if (type === "select" && !options.length) throw new Error("Add at least one choice");
  if (f.id) run("UPDATE task_fields SET name = ?, options = ?, in_list = ? WHERE id = ?", name, JSON.stringify(options), f.in_list ? 1 : 0, f.id);
  else {
    if (taskFields().length >= 20) throw new Error("A task can have up to 20 fields of your own");
    const pos = get<{ p: number | null }>("SELECT max(position) AS p FROM task_fields")?.p ?? 0;
    run("INSERT INTO task_fields (id, name, type, options, in_list, position, created_at) VALUES (?,?,?,?,?,?,?)", uid(), name, type!, JSON.stringify(options), f.in_list ? 1 : 0, pos + 1, now());
  }
  refresh();
}

/** Hides a field everywhere. What was filled in is kept, and comes back with it. */
async function archiveTaskField__impl(id: string, archived: boolean) {
  await requireAdmin();
  run("UPDATE task_fields SET archived_at = ? WHERE id = ?", archived ? now() : null, id);
  refresh();
}

async function moveTaskField__impl(id: string, by: 1 | -1) {
  await requireAdmin();
  const ids = taskFields().map((f) => f.id), i = ids.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  tx(() => ids.forEach((x, n) => run("UPDATE task_fields SET position = ? WHERE id = ?", n + 1, x)));
  refresh();
}

async function setTaskField__impl(taskId: string, fieldId: string, value: string | null) {
  const me = await requireMe();
  const r = taskAccess(taskId, me);
  if (!r) throw new Error("Task not found");
  if (!r.access.edit) throw new Error("View only — only the creator and assignees can edit this task");
  const f = taskFields().find((x) => x.id === fieldId);
  if (!f) throw new Error("That field no longer exists");
  const v = cleanValue(f, value);
  const old = get<{ value: string }>("SELECT value FROM task_values WHERE task_id = ? AND field_id = ?", taskId, fieldId)?.value ?? null;
  if (v === old) return;
  if (v === null) run("DELETE FROM task_values WHERE task_id = ? AND field_id = ?", taskId, fieldId);
  else run("INSERT INTO task_values (task_id, field_id, value) VALUES (?,?,?) ON CONFLICT DO UPDATE SET value = excluded.value", taskId, fieldId, v);
  run("UPDATE tasks SET updated_at = ? WHERE id = ?", now(), taskId);
  record(me.id, "task", taskId, `field:${fieldId}`, old, v);
  if (r.task.kind !== "personal") logActivity(me.id, "task.updated", { taskId, clientId: r.task.client_id, summary: r.task.title, meta: { changes: { [f.name]: [old, v] } } });
  refresh();
}

// ---------------- client info ----------------

async function saveClientInfo__impl(id: string, info: ClientInfo) {
  const me = await requireMe();
  const c = get<Client>("SELECT * FROM clients WHERE id = ?", id);
  if (!c || c.kind === "personal") throw new Error("Client not found");
  if (c.kind === "internal" && !me.is_admin) throw new Error("Only admins can change internal workspaces");
  const v = JSON.stringify(readInfo(info));
  if (v === JSON.stringify(readInfo(c.info))) return;
  run("UPDATE clients SET info = ?, updated_at = ? WHERE id = ?", v, now(), id);
  record(me.id, "client", id, "info", c.info, v);
  logActivity(me.id, "client.updated", { clientId: id, summary: c.name, meta: { fields: ["info"] } });
  refresh();
}

// ---------------- project templates ----------------

type TplRow = { id: string; name: string; team: string | null; tasks: string; created_by: string | null };
const tplRow = (id: string) => get<TplRow>("SELECT * FROM project_templates WHERE id = ?", id);

async function saveProjectTemplate__impl(t: { id?: string; name: string; description?: string; team?: string | null; tasks: TemplateTask[] }) {
  const me = await requireMe();
  const name = clean(t.name, 80), tasks = cleanTasks(t.tasks);
  if (!name) throw new Error("Give the template a name");
  if (!tasks.length) throw new Error("Add at least one task");
  const late = tasks.find((x) => x.due !== null && x.due < x.start);
  if (late) throw new Error(`“${late.title}” is due before it starts`);
  const team = isTeam(t.team) ? t.team : null;
  if (t.id) {
    const cur = tplRow(t.id);
    if (!cur) throw new Error("That template no longer exists");
    if (cur.created_by !== me.id && !me.is_admin) throw new Error("Only its maker or an admin can change it");
    run("UPDATE project_templates SET name = ?, description = ?, team = ?, tasks = ?, updated_at = ? WHERE id = ?", name, clean(t.description, 300), team, JSON.stringify(tasks), now(), t.id);
  } else {
    run("INSERT INTO project_templates (id, name, description, team, tasks, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", uid(), name, clean(t.description, 300), team, JSON.stringify(tasks), me.id, now(), now());
  }
  refresh();
}

async function deleteProjectTemplate__impl(id: string) {
  const me = await requireMe();
  const row = tplRow(id);
  if (!row) return;
  if (row.created_by !== me.id && !me.is_admin) throw new Error("Only its maker or an admin can delete it");
  run("DELETE FROM project_templates WHERE id = ?", id);
  recordRemoved(me.id, id, row.name, [{ table: "project_templates", row }]);
  refresh();
}

/** Makes every ticked task. Undo takes them all away again. */
async function startProject__impl(id: string, o: { clientId: string; name: string; start: string; tasks: TemplateTask[] }) {
  await requireMe();
  const t = tplRow(id);
  if (!t) throw new Error("That template no longer exists");
  if (!get("SELECT 1 FROM clients WHERE id = ? AND kind != 'personal'", o.clientId)) throw new Error("Pick a client");
  if (!isValidDay(o.start)) throw new Error("Pick a start date");
  const tasks = cleanTasks(o.tasks);
  if (!tasks.length) throw new Error("Tick at least one task");
  let made = 0;
  for (const x of tasks) {
    const r = await createTask({
      clientId: o.clientId, title: taskTitle(x.title, o.name), team: t.team, priority: x.priority, pending: x.note,
      assignees: x.assignees.filter((u) => get("SELECT 1 FROM users WHERE id = ? AND active = 1", u)),
      startDate: addDays(o.start, x.start), dueDate: x.due === null ? null : addDays(o.start, x.due),
    });
    if (isActionError(r)) throw new Error(made ? `Made ${made} of ${tasks.length} tasks, then stopped: ${r.__folioError}` : r.__folioError);
    made++;
  }
  refresh();
  return made;
}

// ---------------- saved views ----------------

async function saveView__impl(name: string, href: string) {
  const me = await requireMe();
  const n = clean(name, 60), h = viewHref(href);
  if (!n) throw new Error("Give the view a name");
  if (!h) throw new Error("This list can't be saved as a view");
  if ((get<{ n: number }>("SELECT count(*) AS n FROM saved_views WHERE created_by = ?", me.id)?.n ?? 0) >= 30) throw new Error("You have 30 saved views. Remove one first.");
  const pos = get<{ p: number | null }>("SELECT max(position) AS p FROM saved_views WHERE created_by = ?", me.id)?.p ?? 0;
  run("INSERT INTO saved_views (id, created_by, name, href, position, created_at) VALUES (?,?,?,?,?,?)", uid(), me.id, n, h, pos + 1, now());
  refresh();
}

async function updateView__impl(id: string, patch: { name?: string; href?: string }) {
  const me = await requireMe();
  const v = get<{ name: string; href: string }>("SELECT * FROM saved_views WHERE id = ? AND created_by = ?", id, me.id);
  if (!v) throw new Error("That view no longer exists");
  const h = patch.href === undefined ? v.href : viewHref(patch.href);
  if (!h) throw new Error("This list can't be saved as a view");
  run("UPDATE saved_views SET name = ?, href = ? WHERE id = ?", clean(patch.name ?? v.name, 60) || v.name, h, id);
  refresh();
}

async function deleteView__impl(id: string) {
  const me = await requireMe();
  const row = get<{ id: string; name: string }>("SELECT * FROM saved_views WHERE id = ? AND created_by = ?", id, me.id);
  if (!row) return;
  run("DELETE FROM saved_views WHERE id = ?", id);
  recordRemoved(me.id, id, row.name, [{ table: "saved_views", row }]);
  refresh();
}

// ---------------- automations ----------------

async function saveAutomation__impl(a: { id?: string; name: string; rule: Rule }) {
  const me = await requireAdmin();
  const rule = cleanRule(a.rule);
  const name = clean(a.name, 80);
  if (!name) throw new Error("Give the rule a name");
  const id = a.id ?? uid();
  if (a.id) run("UPDATE automations SET name = ?, rule = ? WHERE id = ?", name, JSON.stringify(rule), id);
  else run("INSERT INTO automations (id, name, rule, created_by, created_at) VALUES (?,?,?,?,?)", id, name, JSON.stringify(rule), me.id, now());
  skipAlreadyOverdue(id, rule);
  refresh();
}

async function toggleAutomation__impl(id: string, active: boolean) {
  await requireAdmin();
  const a = get<{ rule: string }>("SELECT rule FROM automations WHERE id = ?", id);
  if (!a) return;
  if (active) skipAlreadyOverdue(id, JSON.parse(a.rule) as Rule);
  run("UPDATE automations SET active = ? WHERE id = ?", active ? 1 : 0, id);
  refresh();
}

async function deleteAutomation__impl(id: string) {
  const me = await requireAdmin();
  const row = get<{ name: string }>("SELECT * FROM automations WHERE id = ?", id);
  if (!row) return;
  run("DELETE FROM automations WHERE id = ?", id);
  recordRemoved(me.id, id, row.name, [{ table: "automations", row }]);
  refresh();
}

// ---------------- health ----------------

async function clearProblem__impl(id: number | null) {
  await requireAdmin();
  if (id === null) run("UPDATE problems SET cleared_at = ? WHERE cleared_at IS NULL", now());
  else run("UPDATE problems SET cleared_at = ? WHERE id = ?", now(), id);
  refresh();
}

async function sendTestAlert__impl() {
  const me = await requireAdmin();
  notify([me.id], null, { kind: "health", targetType: "health", title: "Test alert", body: "Alerts about backups, disk space and the evening check-in arrive like this." });
  refresh();
}

export const saveTaskField = undoable(saveTaskField__impl);
export const archiveTaskField = undoable(archiveTaskField__impl);
export const moveTaskField = undoable(moveTaskField__impl);
export const setTaskField = undoable(setTaskField__impl);
export const saveClientInfo = undoable(saveClientInfo__impl);
export const saveProjectTemplate = undoable(saveProjectTemplate__impl);
export const deleteProjectTemplate = undoable(deleteProjectTemplate__impl);
export const startProject = undoable(startProject__impl);
export const saveView = undoable(saveView__impl);
export const updateView = undoable(updateView__impl);
export const deleteView = undoable(deleteView__impl);
export const saveAutomation = undoable(saveAutomation__impl);
export const toggleAutomation = undoable(toggleAutomation__impl);
export const deleteAutomation = undoable(deleteAutomation__impl);
export const clearProblem = undoable(clearProblem__impl);
export const sendTestAlert = undoable(sendTestAlert__impl);
