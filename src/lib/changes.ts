// Change history: every edit is written down as "field X went from A to B", so it can be shown, undone and restored.
// Rows here are never changed or deleted. Undoing something adds new rows that point back at the ones they reversed.
import { AsyncLocalStorage } from "node:async_hooks";
import { all, get, now, run, tx, uid } from "./db";
import { atLeast, canDeleteEntry, pageLevel, taskAccessFor, taskAssignees } from "./access";
import { logActivity, notify } from "./activity";
import { indexDoc, unindex } from "./search";
import { loadStatuses } from "./server/workconf";
import { doneDateFor, statusDef, statusesFor } from "./workcfg";
import { TIMEZONE } from "./config";
import { todayKey } from "./time";
import { readInfo } from "./clientinfo";
import { NOTE_STATUSES, PRIORITIES, type Page, type Task } from "./types";

type Me = { id: string; name?: string; is_admin: number };
type Row = Record<string, any>;
export type Entity = "task" | "page" | "client" | "entry" | "comment" | "kbgroup" | "record";
type Change = { id: number; group_id: string; user_id: string; entity: Entity; entity_id: string; field: string; old: string | null; new: string | null; undo_of: number | null; at: number };
type Ref = Pick<Change, "entity" | "entity_id" | "field" | "old" | "new">;

const g = globalThis as unknown as { __folioChangeGroup?: AsyncLocalStorage<string> };
const ctx = (g.__folioChangeGroup ??= new AsyncLocalStorage<string>());

export function inGroup<T>(fn: () => T): T {
  return ctx.getStore() ? fn() : ctx.run(uid(), fn);
}

const js = (v: unknown) => JSON.stringify(v ?? null);
const parse = (s: string | null) => (s === null ? null : JSON.parse(s));

export function record(userId: string, entity: Entity, id: string, field: string, old: unknown, next: unknown, undoOf: number | null = null) {
  if (js(old) === js(next)) return;
  run("INSERT INTO changes (group_id, user_id, entity, entity_id, field, old, new, undo_of, at) VALUES (?,?,?,?,?,?,?,?,?)",
    ctx.getStore() ?? uid(), userId, entity, id, field, js(old), js(next), undoOf, now());
}

/** Before removing rows for good (a database column, a view, a conversion…): keep a copy that can be put back. */
export function recordRemoved(userId: string, id: string, name: string, rows: { table: string; row: Row }[]) {
  record(userId, "record", id, "removed", { name, rows: rows.map((r) => ({ table: r.table, row: { ...r.row } })) }, null);
}

// ---------- what can be restored, and by whom ----------

const TASK_LABELS: Record<string, string> = {
  title: "Title", status: "Status", priority: "Priority", due_date: "Deadline", tags: "Tags", recurrence: "Repeat", client_id: "Client", team: "Team",
  pending: "Pending note", images: "Images", start_date: "Start date", assignees: "Assignees", trashed: "Trash", created: "Created",
};
const PAGE_LABELS: Record<string, string> = {
  title: "Title", icon: "Icon", cover: "Cover", full_width: "Full width", small_text: "Small text", font: "Font", locked: "Lock", verified_until: "Verified",
  visibility: "Visibility", parent_id: "Location", trashed: "Trash", created: "Created", kb_status: "Status", notebook_id: "Notebook", topics: "Topics", archived: "Archive",
};
const CLIENT_LABELS: Record<string, string> = { name: "Name", color: "Colour", contact: "Contact", notes: "Notes", status: "Status", logo: "Logo", code: "Code", sort_order: "Order", info: "Client info" };
const GROUP_LABELS: Record<string, string> = { name: "Name", icon: "Icon", color: "Colour", trashed: "Trash", created: "Created" };
/** These follow another field (and are undone with it), so they aren't listed on their own. */
const HIDDEN: Record<string, string[]> = { task: ["completed_at", "done_date", "status_changed_at"], page: ["position", "owner_id"] };
const hidden = (c: { entity: string; field: string }) => !!HIDDEN[c.entity]?.includes(c.field);

const FLAGS = ["trashed", "created", "archived"];
const RECORD_TABLES = ["db_properties", "db_cells", "db_views", "conversions", "daily_templates", "project_templates", "saved_views", "automations"];
const TASK_COLS = ["title", "status", "priority", "due_date", "tags", "recurrence", "client_id", "team", "pending", "images", "start_date"];
const PAGE_COLS = ["title", "icon", "cover", "full_width", "small_text", "font", "locked", "verified_until", "visibility", "parent_id"];
const CLIENT_COLS = ["name", "color", "contact", "notes", "status", "logo", "code", "sort_order", "info"];
const GROUP_COLS = ["name", "icon", "color"];

const TABLE: Partial<Record<Entity, string>> = { task: "tasks", page: "pages", client: "clients", entry: "entries", comment: "comments", kbgroup: "kb_groups" };
function load(entity: Entity, id: string): Row | undefined {
  return entity === "record" ? { id } : get(`SELECT * FROM ${TABLE[entity]} WHERE id = ?`, id);
}

const noteRow = (id: string) => get<Row>("SELECT * FROM kb_notes WHERE page_id = ?", id);
export const noteTopics = (pageId: string) => all<{ topic_id: string }>("SELECT topic_id FROM kb_note_topics WHERE page_id = ? ORDER BY topic_id", pageId).map((t) => t.topic_id);

type Snapshot = { name: string; rows: { table: string; row: Row }[] };
function exists(snap: Snapshot | null) {
  const first = snap?.rows[0];
  return !!first && RECORD_TABLES.includes(first.table) && !!get(`SELECT 1 FROM ${first.table} WHERE id = ?`, first.row.id);
}

function read(c: Ref): unknown {
  const { entity, entity_id: id, field } = c;
  if (entity === "record") {
    const snap = parse(c.old) ?? parse(c.new);
    return exists(snap) ? snap : null;
  }
  const r = load(entity, id);
  if (!r) return null;
  if (field === "trashed") return !!(r.trashed_at ?? r.deleted_at);
  if (field === "created") return !(r.trashed_at ?? r.deleted_at);
  if (entity === "task" && field === "assignees") return taskAssignees(id).sort();
  if (entity === "task" && field.startsWith("field:")) return get<{ value: string }>("SELECT value FROM task_values WHERE task_id = ? AND field_id = ?", id, field.slice(6))?.value ?? null;
  if (entity === "page") {
    if (field.startsWith("cell:")) return parse(get<{ value: string }>("SELECT value FROM db_cells WHERE row_id = ? AND property_id = ?", id, field.slice(5))?.value ?? null);
    if (field === "kb_status") return noteRow(id)?.status ?? null;
    if (field === "notebook_id") return noteRow(id)?.notebook_id ?? null;
    if (field === "archived") return !!noteRow(id)?.archived_at;
    if (field === "topics") return noteTopics(id);
  }
  return r[field] ?? null;
}

/** Who may see an item's history. */
export function canSee(entity: Entity, id: string, me: Me): boolean {
  const r = load(entity, id);
  if (!r) return false;
  if (entity === "task") return taskAccessFor(r as Task, taskAssignees(id), me).view;
  if (entity === "page") return atLeast(pageLevel(id, me), "view");
  return entity === "client" || entity === "kbgroup";
}

/** Same rules as making the change in the first place. Returns why not, or null when allowed. */
function denied(c: Ref, me: Me): string | null {
  const { entity, entity_id: id, field } = c;
  const r = load(entity, id);
  if (!r) return "It no longer exists";
  const flag = field === "trashed" || field === "created";
  if (entity === "task") {
    const a = taskAccessFor(r as Task, taskAssignees(id), me);
    if (!a.view) return "Not found";
    if (["client_id", "assignees"].includes(field) || flag ? !a.manage : !a.edit) return "You don't have permission to change this on the task";
    if (r.deleted_at && !flag) return "Restore the task from Trash first";
    return null;
  }
  if (entity === "page") {
    const full = flag || ["locked", "visibility", "parent_id"].includes(field);
    if (!atLeast(pageLevel(id, me), full ? "full" : "edit")) return "You don't have permission to change this page";
    if (r.trashed_at && !flag) return "Restore it from Trash first";
    const locked = r.locked || (r.kind === "row" && get("SELECT 1 FROM pages WHERE id = ? AND locked = 1", r.parent_id));
    return locked && field !== "locked" && !flag ? "It's locked" : null;
  }
  if (entity === "client") return r.kind === "personal" ? "Not found" : r.kind === "internal" && !me.is_admin ? "Only admins can change internal workspaces" : null;
  if (entity === "kbgroup") return flag && r.created_by !== me.id && !me.is_admin ? "Only its creator or an admin can do that" : null;
  if (entity === "entry") {
    const t = get<Task>("SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL", r.task_id);
    if (!t) return "The task is in Trash";
    const a = taskAccessFor(t, taskAssignees(t.id), me);
    return canDeleteEntry({ author_id: r.author_id, deleted_at: null }, a, me) ? null : "Only the author or the task's creator can do that";
  }
  if (entity === "comment") return r.author_id === me.id || me.is_admin ? null : "Only the author can do that";
  // removed records
  const first = ((parse(c.old) ?? parse(c.new)) as Snapshot | null)?.rows[0];
  if (!first || !RECORD_TABLES.includes(first.table)) return "It can't be put back";
  if (first.row.database_id) {
    const db = get<Page>("SELECT * FROM pages WHERE id = ?", first.row.database_id);
    if (!db) return "Its database no longer exists";
    if (db.trashed_at) return "Restore the database from Trash first";
    if (db.locked) return "The database is locked";
    return atLeast(pageLevel(db.id, me), "edit") ? null : "You can't edit that database";
  }
  if (first.table === "automations" && !me.is_admin) return "Only an admin can do that";
  return first.row.created_by === me.id || me.is_admin ? null : "Only its creator or an admin can do that";
}

const bodyOf = (name: string) => get<{ text: string }>("SELECT text FROM docs WHERE name = ?", name)?.text ?? "";
function reindexTask(id: string, title: string) {
  const entries = all<{ text: string }>("SELECT text FROM entries WHERE task_id = ? AND deleted_at IS NULL", id).map((e) => e.text).join("\n");
  indexDoc("task", id, title, `${bodyOf(`task:${id}`)}\n${entries}`);
}

const CANT = "That can't be restored";

/** Puts a value in place, refusing anything that would no longer make sense. */
function write(c: Ref, value: any, me: Me) {
  const { entity, entity_id: id, field } = c;
  const t = now();
  if (entity === "record") {
    const rows = ((value ?? parse(c.old) ?? parse(c.new)) as Snapshot).rows.filter((r) => RECORD_TABLES.includes(r.table));
    if (!value) {
      if (rows[0].table === "db_properties") run("DELETE FROM db_cells WHERE property_id = ?", rows[0].row.id);
      run(`DELETE FROM ${rows[0].table} WHERE id = ?`, rows[0].row.id);
      return;
    }
    for (const { table, row } of rows) {
      if (table === "db_cells" && !get("SELECT 1 FROM pages WHERE id = ?", row.row_id)) continue;
      const known = new Set(all<{ name: string }>(`PRAGMA table_info(${table})`).map((x) => x.name));
      const keys = Object.keys(row).filter((k) => known.has(k));
      run(`INSERT OR IGNORE INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(",")})`, ...keys.map((k) => row[k]));
    }
    return;
  }
  const r = load(entity, id)!;
  if (field === "trashed" || field === "created") return setGone(entity, id, r, field === "trashed" ? !!value : !value, me);
  if (entity === "task") {
    if (field === "assignees") {
      run("DELETE FROM task_assignees WHERE task_id = ?", id);
      for (const u of value as string[]) if (get("SELECT 1 FROM users WHERE id = ?", u)) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, u);
    } else if (field.startsWith("field:")) {
      const f = field.slice(6);
      if (!get("SELECT 1 FROM task_fields WHERE id = ? AND archived_at IS NULL", f)) throw new Error("That field no longer exists");
      if (value === null) run("DELETE FROM task_values WHERE task_id = ? AND field_id = ?", id, f);
      else run("INSERT INTO task_values (task_id, field_id, value) VALUES (?,?,?) ON CONFLICT DO UPDATE SET value = excluded.value", id, f, String(value));
    } else {
      if (!TASK_COLS.includes(field)) throw new Error(CANT);
      if (field === "client_id" && !get("SELECT 1 FROM clients WHERE id = ?", value)) throw new Error("That client no longer exists");
      run(`UPDATE tasks SET ${field} = ? WHERE id = ?`, value, id);
      if (field === "title" && r.kind !== "personal") reindexTask(id, value);
    }
    run("UPDATE tasks SET updated_at = ? WHERE id = ?", t, id);
  } else if (entity === "client") {
    if (!CLIENT_COLS.includes(field)) throw new Error(CANT);
    if (field === "code" && value && get("SELECT 1 FROM clients WHERE upper(code) = ? AND id != ?", String(value).toUpperCase(), id)) throw new Error(`Code ${value} is now used by another client`);
    run(`UPDATE clients SET ${field} = ?, updated_at = ? WHERE id = ?`, value, t, id);
    const n = load("client", id)!;
    indexDoc("client", id, n.name, `${n.contact}\n${n.notes}`);
  } else if (entity === "kbgroup") {
    if (!GROUP_COLS.includes(field)) throw new Error(CANT);
    run(`UPDATE kb_groups SET ${field} = ? WHERE id = ?`, value, id);
  } else if (entity === "page") {
    writePage(id, r, field, value, me);
    run("UPDATE pages SET updated_at = ?, updated_by = ? WHERE id = ?", t, me.id, id);
  } else throw new Error(CANT);
}

function setGone(entity: Entity, id: string, r: Row, gone: boolean, me: Me) {
  const t = gone ? now() : null;
  const by = gone ? me.id : null;
  if (entity === "task") {
    run("UPDATE tasks SET deleted_at = ? WHERE id = ?", t, id);
    if (gone) unindex("task", id);
    else if (r.kind !== "personal") reindexTask(id, r.title);
  } else if (entity === "page") {
    if (gone) {
      run("UPDATE pages SET trashed_at = ?, trashed_by = ? WHERE id = ?", t, by, id);
      unindex("page", id);
      unindex("row", id);
      return;
    }
    const parentOk = r.parent_id ? !!get("SELECT 1 FROM pages WHERE id = ? AND trashed_at IS NULL", r.parent_id) : true;
    if (!parentOk && r.kind === "row") throw new Error("Restore its database from Trash first");
    run("UPDATE pages SET trashed_at = NULL, trashed_by = NULL, parent_id = ? WHERE id = ?", parentOk ? r.parent_id : null, id);
    indexDoc(r.kind === "row" ? "row" : "page", id, r.title, bodyOf(`page:${id}`));
  } else if (entity === "kbgroup") run("UPDATE kb_groups SET trashed_at = ?, trashed_by = ? WHERE id = ?", t, by, id);
  else if (entity === "comment") run("UPDATE comments SET deleted_at = ? WHERE id = ?", t, id);
  else if (entity === "entry") {
    run("UPDATE entries SET deleted_at = ?, deleted_by = ? WHERE id = ?", t, by, id);
    reindexTask(r.task_id, get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", r.task_id)?.title ?? "");
  } else throw new Error(CANT);
}

function writePage(id: string, r: Row, field: string, value: any, me: Me) {
  if (field.startsWith("cell:")) {
    const p = field.slice(5);
    if (!get("SELECT 1 FROM db_properties WHERE id = ? AND database_id = ?", p, r.parent_id)) throw new Error("That column no longer exists");
    if (value === null) run("DELETE FROM db_cells WHERE row_id = ? AND property_id = ?", id, p);
    else run("INSERT INTO db_cells (row_id, property_id, value) VALUES (?,?,?) ON CONFLICT DO UPDATE SET value = excluded.value", id, p, js(value));
  } else if (field === "kb_status") run("UPDATE kb_notes SET status = ? WHERE page_id = ?", value, id);
  else if (field === "archived") run("UPDATE kb_notes SET archived_at = ? WHERE page_id = ?", value ? now() : null, id);
  else if (field === "notebook_id") {
    if (value && !get("SELECT 1 FROM kb_groups WHERE id = ? AND kind = 'notebook'", value)) throw new Error("That notebook no longer exists");
    run("UPDATE kb_notes SET notebook_id = ? WHERE page_id = ?", value, id);
  } else if (field === "topics") {
    run("DELETE FROM kb_note_topics WHERE page_id = ?", id);
    for (const x of value as string[]) if (get("SELECT 1 FROM kb_groups WHERE id = ? AND kind = 'topic'", x)) run("INSERT INTO kb_note_topics (page_id, topic_id) VALUES (?,?)", id, x);
  } else {
    if (!PAGE_COLS.includes(field)) throw new Error(CANT);
    if (field === "parent_id" && value) {
      if (!get("SELECT 1 FROM pages WHERE id = ? AND trashed_at IS NULL", value)) throw new Error("The page it was in is gone");
      if (!atLeast(pageLevel(value, me), "edit")) throw new Error("You can't edit the page it was in");
      for (let cur: string | null = value, i = 0; cur && i < 100; i++) {
        if (cur === id) throw new Error("It can't go back inside its own sub-page");
        cur = get<{ parent_id: string | null }>("SELECT parent_id FROM pages WHERE id = ?", cur)?.parent_id ?? null;
      }
    }
    run(`UPDATE pages SET ${field} = ? WHERE id = ?`, value, id);
    if (field === "title") indexDoc(r.kind === "row" ? "row" : "page", id, value, bodyOf(`page:${id}`));
  }
}

// ---------- undo & restore ----------

export type Conflict = { changeId: number; what: string; field: string; now: string; by: string | null; at: number | null; back: string; seen: string };
export type UndoResult = { ok: true; label: string; failed: string[] } | { ok: false; conflicts: Conflict[] };
/** change id -> the current value the person was shown before choosing to overwrite it */
export type Seen = Record<number, string>;

type Step = { first: Change; last: Change; target: any };

/** Reverses a set of changes (newest first). Asks (returns conflicts) when something was changed again since. */
function reverse(changes: Change[], me: Me, seen: Seen): UndoResult {
  const steps = new Map<string, Step>();
  for (const c of changes.filter((x) => !hidden(x))) {
    const k = `${c.entity}|${c.entity_id}|${c.field}`;
    const s = steps.get(k);
    if (s) s.last = c;
    else steps.set(k, { first: c, last: c, target: parse(c.old) });
  }
  const conflicts: Conflict[] = [];
  const failed: string[] = [];
  const todo: Step[] = [];
  for (const s of [...steps.values()].reverse()) {
    const why = denied(s.last, me);
    const name = nameOf(s.last);
    if (why) { failed.push(`${name}: ${why}`); continue; }
    const cur = read(s.last);
    if (js(cur) === js(s.target)) continue;
    if (js(cur) !== (s.last.new ?? "null") && seen[s.last.id] !== js(cur)) {
      const by = get<{ user_id: string; at: number; name: string | null }>(
        "SELECT c.user_id, c.at, u.name FROM changes c LEFT JOIN users u ON u.id = c.user_id WHERE c.entity = ? AND c.entity_id = ? AND c.field = ? AND c.id > ? ORDER BY c.id DESC LIMIT 1",
        s.last.entity, s.last.entity_id, s.last.field, s.last.id);
      conflicts.push({
        changeId: s.last.id, what: name, field: labelOf(s.last), now: show(s.last, cur), by: by?.user_id === me.id ? "you" : by?.name ?? null, at: by?.at ?? null,
        back: show(s.last, s.target), seen: js(cur),
      });
    }
    todo.push(s);
  }
  if (conflicts.length) return { ok: false, conflicts };
  if (!todo.length) throw new Error(failed[0] ?? "It's already back to how it was");

  tx(() => {
    for (const s of todo) {
      const { entity, entity_id: id } = s.last;
      const before = read(s.last);
      const row = load(entity, id)!;
      // values that travel with this one (dates set by a status, a page's place in its list)
      const along: Record<string, unknown> = {};
      if (entity === "task" && s.last.field === "status") {
        const statuses = loadStatuses();
        if (!statusesFor(statuses, row.team).some((x) => x.id === s.target)) throw new Error("That status isn't used by this task's team any more");
        along.status_changed_at = now();
        // untouched since: the dates it set are in the same group, and go back with it. Otherwise work them out afresh.
        if (js(before) !== (s.last.new ?? "null")) {
          along.completed_at = statusDef(statuses, s.target).kind === "done" ? row.completed_at ?? now() : null;
          along.done_date = doneDateFor(statuses, s.target, todayKey(TIMEZONE), row as Task);
        }
      }
      const follows = (entity === "task" && s.last.field === "status") || (entity === "page" && ["parent_id", "visibility"].includes(s.last.field));
      if (follows) for (const c of [...changes].reverse()) if (c.entity === entity && c.entity_id === id && hidden(c)) along[c.field] = parse(c.old);
      for (const [k, v] of Object.entries(along)) {
        record(me.id, entity, id, k, row[k], v, s.first.id);
        run(`UPDATE ${TABLE[entity]} SET ${k} = ? WHERE id = ?`, v as any, id);
      }
      write(s.last, s.target, me);
      record(me.id, entity, id, s.last.field, before, s.target, s.first.id);
      log(s, before, row, me);
    }
  });
  return { ok: true, label: describe(todo.map((s) => ({ ...s.last, new: js(s.target) }))), failed };
}

function log(s: Step, before: unknown, row: Row, me: Me) {
  const { entity, entity_id: id, field } = s.last;
  const to = show(s.last, s.target);
  if (entity === "task") {
    if (row.kind === "personal") return;
    if (field === "status") {
      logActivity(me.id, statusDef(loadStatuses(), s.target).kind === "done" ? "task.completed" : "task.status", { taskId: id, clientId: row.client_id, summary: row.title, meta: { from: before, to: s.target, team: row.team, undo: true } });
      notify([row.created_by, ...taskAssignees(id)], me.id, { kind: "status", targetType: "task", targetId: id, title: `${me.name ?? "Someone"} moved “${row.title}” back to ${to}` });
    } else logActivity(me.id, "task.reverted", { taskId: id, clientId: row.client_id, summary: row.title, meta: { field: labelOf(s.last), to } });
  } else if (entity === "page") logActivity(me.id, "page.reverted", { pageId: id, summary: row.title || "Untitled", meta: { field: labelOf(s.last), to } });
  else if (entity === "client") logActivity(me.id, "client.updated", { clientId: id, summary: row.name, meta: { fields: [field], undo: true } });
}

const groupRows = (group: string) => all<Change>("SELECT * FROM changes WHERE group_id = ? ORDER BY id", group);

function isUndone(group: string, depth = 0): boolean {
  if (depth > 20) return false;
  const by = all<{ group_id: string }>("SELECT DISTINCT u.group_id FROM changes u JOIN changes c ON u.undo_of = c.id WHERE c.group_id = ? AND u.group_id != ?", group, group);
  return by.some((b) => !isUndone(b.group_id, depth + 1));
}

/** Quick undo: only ever the person's own changes. */
export function undoGroup(group: string, me: Me, seen: Seen = {}): UndoResult {
  const rows = groupRows(group);
  if (!rows.length) throw new Error("There's nothing to undo");
  if (rows.some((r) => r.user_id !== me.id)) throw new Error("You can only undo your own changes");
  return reverse(rows, me, seen);
}

/** Ctrl+Z: the person's latest change from the last hour that isn't undone yet. */
export function lastUndoable(me: Me): string | null {
  const recent = all<{ group_id: string }>(
    "SELECT group_id FROM changes WHERE user_id = ? AND undo_of IS NULL AND at > ? GROUP BY group_id ORDER BY max(id) DESC LIMIT 50", me.id, now() - 3600_000);
  return recent.find((r) => groupRows(r.group_id).some((c) => !hidden(c)) && !isUndone(r.group_id))?.group_id ?? null;
}

export type LastChange = { group: string; label: string; age: number; undo: boolean };
/** The person's newest change, for the undo bar. */
export function latestChange(userId: string): LastChange | null {
  const c = get<Change>("SELECT * FROM changes WHERE user_id = ? ORDER BY id DESC LIMIT 1", userId);
  if (!c) return null;
  const age = now() - c.at;
  if (age > 60_000) return { group: c.group_id, label: "", age, undo: false };
  // undoing an undo is a redo, so it counts as a normal change again (and so on)
  let undo = false;
  for (let id = c.undo_of, i = 0; id && i < 100; i++) { undo = !undo; id = get<{ undo_of: number | null }>("SELECT undo_of FROM changes WHERE id = ?", id)?.undo_of ?? null; }
  return { group: c.group_id, label: describe(groupRows(c.group_id)), age, undo };
}

/** From the history list: put one field back to what it was before this change. Anyone who could edit the field may do it. */
export function restoreChange(changeId: number, me: Me, seen: Seen = {}): UndoResult {
  const c = get<Change>("SELECT * FROM changes WHERE id = ?", changeId);
  if (!c || hidden(c)) throw new Error("Not found");
  const rows = groupRows(c.group_id).filter((x) => x.id === c.id || (hidden(x) && x.entity === c.entity && x.entity_id === c.entity_id));
  return reverse(rows, me, seen);
}

export type HistoryRow = { id: number; user_id: string; at: number; label: string; from: string; to: string; sentence: string | null; undo: boolean; canRestore: boolean };
export function historyOf(entity: Entity, id: string, me: Me): HistoryRow[] {
  if (!canSee(entity, id, me)) return [];
  const FLAG_TEXT: Record<string, [string, string]> = { trashed: ["Restored from Trash", "Moved to Trash"], created: ["Removed", "Created"], archived: ["Taken out of the archive", "Archived"] };
  return all<Change>("SELECT * FROM changes WHERE entity = ? AND entity_id = ? ORDER BY id DESC LIMIT 300", entity, id).filter((c) => !hidden(c)).map((c) => ({
    id: c.id, user_id: c.user_id, at: c.at, label: labelOf(c), from: show(c, parse(c.old)), to: show(c, parse(c.new)),
    sentence: FLAG_TEXT[c.field]?.[parse(c.new) ? 1 : 0] ?? null, undo: !!c.undo_of,
    canRestore: c.field !== "created" && js(read(c)) !== (c.old ?? "null") && !denied(c, me),
  }));
}

export type RemovedRow = { changeId: number; name: string; at: number; user_id: string; where: string };
/** Removed columns, views, conversions… that this person could put back. */
export function removedRecords(me: Me): RemovedRow[] {
  const seen = new Set<string>();
  return all<Change>("SELECT * FROM changes WHERE entity = 'record' ORDER BY id DESC LIMIT 500").filter((c) => {
    if (seen.has(c.entity_id)) return false;
    seen.add(c.entity_id);
    return c.old !== "null" && !denied(c, me) && !exists(parse(c.old));
  }).map((c) => {
    const snap: Snapshot = parse(c.old);
    const first = snap.rows[0];
    const db = first.row.database_id ? get<{ title: string }>("SELECT title FROM pages WHERE id = ?", first.row.database_id)?.title || "Untitled" : null;
    return { changeId: c.id, name: snap.name, at: c.at, user_id: c.user_id, where: db ? `Removed from ${db}` : "Check-ins" };
  });
}

// ---------- words ----------

function labelOf(c: { entity: string; field: string }): string {
  if (c.field.startsWith("cell:")) return get<{ name: string }>("SELECT name FROM db_properties WHERE id = ?", c.field.slice(5))?.name ?? "Column";
  if (c.field.startsWith("field:")) return get<{ name: string }>("SELECT name FROM task_fields WHERE id = ?", c.field.slice(6))?.name ?? "Field";
  const m = c.entity === "task" ? TASK_LABELS : c.entity === "page" ? PAGE_LABELS : c.entity === "client" ? CLIENT_LABELS : GROUP_LABELS;
  return m[c.field] ?? c.field;
}

function nameOf(c: Ref): string {
  if (c.entity === "record") return (parse(c.old) ?? parse(c.new))?.name ?? "Item";
  if (c.entity === "entry") return "Entry";
  if (c.entity === "comment") return "Comment";
  const r = load(c.entity, c.entity_id);
  return r?.title || r?.name || "Untitled";
}

const cut = (s: string, n = 140) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const day = (s: string) => {
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(+d) ? s : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
const named = (table: "kb_groups" | "users" | "clients" | "db_properties", id: string) => get<{ name: string }>(`SELECT name FROM ${table} WHERE id = ?`, id)?.name;

/** A stored value the way a person would say it. */
function show(c: { entity: string; field: string }, v: any): string {
  const f = c.field;
  if (f === "trashed") return v ? "In Trash" : "Not in Trash";
  if (f === "created") return v ? "Kept" : "Removed";
  if (f === "archived") return v ? "Archived" : "Not archived";
  if (c.entity === "record") return v ? "Kept" : "Removed";
  if (f === "parent_id") return v ? get<{ title: string }>("SELECT title FROM pages WHERE id = ?", v)?.title || "Untitled" : "Top level";
  if (["full_width", "small_text", "locked"].includes(f)) return v ? "On" : "Off";
  if (v === null || v === undefined || v === "" || v === "[]" || (Array.isArray(v) && !v.length)) return "Empty";
  if (c.entity === "task") {
    if (f === "status") return statusDef(loadStatuses(), v).label;
    if (f === "priority") return PRIORITIES.find((p) => p.id === v)?.label ?? v;
    if (f === "due_date" || f === "start_date") return day(v);
    if (f === "client_id") return named("clients", v) ?? "Removed client";
    if (f === "assignees") return (v as string[]).map((u) => named("users", u) ?? "Someone").join(", ");
    if (f === "tags") return JSON.parse(v).join(", ");
    if (f.startsWith("field:")) {
      const type = get<{ type: string }>("SELECT type FROM task_fields WHERE id = ?", f.slice(6))?.type;
      return type === "person" ? named("users", v) ?? "Someone" : type === "date" ? day(v) : type === "checkbox" ? "Yes" : cut(String(v));
    }
  }
  if (c.entity === "client" && f === "info") {
    const i = readInfo(v), n = (x: number, one: string, many: string) => (x ? `${x} ${x === 1 ? one : many}` : "");
    return [n(i.links.length, "link", "links"), n(i.people.length, "person", "people"), n(i.themes.length, "theme", "themes"), n(i.notes.length, "note", "notes")].filter(Boolean).join(", ") || "Empty";
  }
  if (f === "kb_status") return NOTE_STATUSES.find((s) => s.id === v)?.label ?? v;
  if (f === "notebook_id") return named("kb_groups", v) ?? "Removed";
  if (f === "topics") return (v as string[]).map((x) => named("kb_groups", x) ?? "Removed").join(", ");
  if (f === "verified_until") return `until ${day(new Date(v).toISOString().slice(0, 10))}`;
  if (f === "cover" || f === "logo") return "An image";
  if (f === "visibility") return v === "private" ? "Private" : "Workspace";
  if (c.entity === "client" && f === "status") return String(v).replace(/^./, (x) => x.toUpperCase());
  if (f.startsWith("cell:")) {
    const opts = JSON.parse(get<{ config: string }>("SELECT config FROM db_properties WHERE id = ?", f.slice(5))?.config || "{}").options as { id: string; name: string }[] | undefined;
    const one = (x: any): string => opts?.find((o) => o.id === x)?.name ?? (x === true ? "Yes" : x && typeof x === "object" ? x.start ?? x.name ?? "A value" : named("users", String(x)) ?? String(x));
    return cut(Array.isArray(v) ? v.map(one).join(", ") : one(v));
  }
  return cut(String(v));
}

const NOUNS: Record<string, string> = { task: "tasks", page: "pages", client: "clients", entry: "entries", comment: "comments", kbgroup: "items", record: "items" };

/** "Status changed to Done", "3 tasks: status changed to Done", "“Homepage” moved to Trash"… */
function describe(rows: Change[]): string {
  const list = rows.filter((c) => !hidden(c) && c.field !== "created");
  if (!list.length) return rows.length > 1 ? `${rows.length} items added` : rows.length ? "Added" : "";
  const c = list[0];
  const next = parse(c.new);
  const ids = new Set(list.map((x) => x.entity_id)).size;
  const many = ids > 1 ? `${ids} ${list.every((x) => x.entity === c.entity) ? NOUNS[c.entity] : "items"}` : null;
  const who = many ?? (c.entity === "entry" || c.entity === "comment" ? nameOf(c) : `“${cut(nameOf(c), 50)}”`);
  if (c.field === "removed") return `${who} ${next ? "put back" : "removed"}`;
  if (c.field === "trashed") return `${who} ${next ? "moved to Trash" : "restored"}`;
  if (c.field === "archived") return `${who} ${next ? "archived" : "taken out of the archive"}`;
  const fields = [...new Set(list.map((x) => labelOf(x)))];
  let text: string;
  if (fields.length > 1) text = `${fields.map((l, i) => (i ? l.toLowerCase() : l)).join(" and ")} changed`;
  else {
    const said = show(c, next);
    text = said === "Empty" ? `${fields[0]} cleared` : said.length > 60 || c.field === "color" || (many && new Set(list.map((x) => x.new)).size > 1) ? `${fields[0]} changed`
      : c.field === "parent_id" ? (said === "Top level" ? "Moved to the top level" : `Moved to ${said}`) : `${fields[0]} changed to ${said}`;
  }
  return many ? `${many}: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
}
