"use server";
import { undoable } from "@/lib/undoable";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { all, get, now, run, setSetting, tx, uid } from "@/lib/db";
import { atLeast, pageLevel, requirePageLevel, taskAccessFor, taskAssignees } from "@/lib/access";
import { logActivity } from "@/lib/activity";
import { canSee, record } from "@/lib/changes";
import { myTrash } from "@/lib/server/trash";
import { indexDoc, unindex } from "@/lib/search";
import type { Level, Page, Task } from "@/lib/types";
import { blocksToState } from "@/lib/server/seed";
import { bn } from "@/lib/server/bn";

const refresh = () => revalidatePath("/", "layout");

async function createPage__impl(input: { parentId?: string | null; kind?: "page" | "database"; title?: string; visibility?: "workspace" | "private"; icon?: string | null }) {
  const me = await requireMe();
  if (input.parentId) requirePageLevel(input.parentId, me, "edit");
  const id = uid();
  const t = now();
  const kind = input.kind ?? "page";
  const position = (get<{ p: number }>("SELECT coalesce(max(position),0) AS p FROM pages WHERE parent_id IS ?", input.parentId ?? null)?.p ?? 0) + 1;
  tx(() => {
    run(
      `INSERT INTO pages (id, parent_id, kind, title, icon, visibility, owner_id, position, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, input.parentId ?? null, kind, (input.title ?? "").slice(0, 300), input.icon ?? null,
      input.parentId ? "workspace" : input.visibility ?? "workspace", me.id, position, me.id, t, me.id, t,
    );
    if (kind === "database") {
      run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)",
        uid(), id, "Status", "status", JSON.stringify({ options: [
          { id: "todo", name: "Not started", color: "gray", group: "todo" },
          { id: "doing", name: "In progress", color: "blue", group: "in_progress" },
          { id: "done", name: "Done", color: "green", group: "complete" },
        ] }), 1);
      run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", uid(), id, "Assignee", "person", "{}", 2);
      run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", uid(), id, "Date", "date", "{}", 3);
      run("INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", uid(), id, "Table", "table", "{}", 1);
    }
  });
  logActivity(me.id, kind === "database" ? "database.created" : "page.created", { pageId: id, summary: input.title || "Untitled" });
  indexDoc("page", id, input.title ?? "", "");
  refresh();
  return id;
}

async function updatePage__impl(id: string, patch: Partial<Pick<Page, "title" | "icon" | "cover" | "full_width" | "small_text" | "font" | "locked" | "verified_until" | "visibility">>) {
  const me = await requireMe();
  const page = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!page) throw new Error("Page not found");
  const lvl = pageLevel(id, me);
  const needsFull = patch.locked !== undefined || patch.visibility !== undefined;
  if (!atLeast(lvl, needsFull ? "full" : "edit")) throw new Error("You can't edit this page");
  if (page.locked && patch.locked === undefined && (patch.title !== undefined || patch.icon !== undefined || patch.cover !== undefined)) {
    throw new Error("Page is locked");
  }
  const allowed = ["title", "icon", "cover", "full_width", "small_text", "font", "locked", "verified_until", "visibility"] as const;
  const sets: string[] = [];
  const params: any[] = [];
  for (const k of allowed) {
    if (patch[k] === undefined) continue;
    let v: any = patch[k];
    if (k === "title") v = String(v).slice(0, 300);
    if (typeof v === "boolean") v = v ? 1 : 0;
    if (k === "visibility" && page.parent_id) continue;
    sets.push(`${k} = ?`); params.push(v);
    record(me.id, "page", id, k, page[k], v);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?", "updated_by = ?"); params.push(now(), me.id);
  run(`UPDATE pages SET ${sets.join(", ")} WHERE id = ?`, ...params, id);
  if (patch.title !== undefined) {
    const text = get<{ text: string }>("SELECT text FROM docs WHERE name = ?", `page:${id}`)?.text ?? "";
    indexDoc(page.kind === "row" ? "row" : "page", id, patch.title, text);
  }
  refresh();
}

function isDescendant(candidateId: string, ancestorId: string) {
  let cur: string | null = candidateId;
  let guard = 0;
  while (cur && guard++ < 100) {
    if (cur === ancestorId) return true;
    cur = get<{ parent_id: string | null }>("SELECT parent_id FROM pages WHERE id = ?", cur)?.parent_id ?? null;
  }
  return false;
}

async function movePage__impl(id: string, parentId: string | null, beforeId?: string | null) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  if (parentId) {
    requirePageLevel(parentId, me, "edit");
    if (isDescendant(parentId, id)) throw new Error("Can't move a page inside itself");
    const parent = get<Page>("SELECT kind FROM pages WHERE id = ?", parentId);
    if (parent?.kind === "database") throw new Error("Drop pages into a database by adding a row instead");
  }
  const siblings = all<{ id: string; position: number }>("SELECT id, position FROM pages WHERE parent_id IS ? AND id != ? AND trashed_at IS NULL AND kind != 'row' ORDER BY position", parentId, id);
  let position: number;
  const idx = beforeId ? siblings.findIndex((s) => s.id === beforeId) : -1;
  if (idx === -1) position = (siblings.at(-1)?.position ?? 0) + 1;
  else position = idx === 0 ? siblings[0].position - 1 : (siblings[idx - 1].position + siblings[idx].position) / 2;
  const was = get<Page>("SELECT parent_id, position FROM pages WHERE id = ?", id);
  run("UPDATE pages SET parent_id = ?, position = ?, updated_at = ? WHERE id = ?", parentId, position, now(), id);
  // reordering inside the same page isn't worth an undo bar
  if (was && was.parent_id !== parentId) {
    record(me.id, "page", id, "parent_id", was.parent_id, parentId);
    record(me.id, "page", id, "position", was.position, position);
  }
  refresh();
}

async function setPrivate__impl(id: string, isPrivate: boolean) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  const was = get<Page>("SELECT * FROM pages WHERE id = ?", id)!;
  run("UPDATE pages SET visibility = ?, parent_id = CASE WHEN ? THEN NULL ELSE parent_id END, owner_id = COALESCE(owner_id, ?) WHERE id = ?",
    isPrivate ? "private" : "workspace", isPrivate ? 1 : 0, me.id, id);
  const is = get<Page>("SELECT * FROM pages WHERE id = ?", id)!;
  for (const k of ["visibility", "parent_id", "owner_id", "position"] as const) record(me.id, "page", id, k, was[k], is[k]);
  refresh();
}

async function trashPage__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  const p = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  run("UPDATE pages SET trashed_at = ?, trashed_by = ? WHERE id = ?", now(), me.id, id);
  unindex("page", id);
  record(me.id, "page", id, "trashed", false, true);
  logActivity(me.id, "page.trashed", { pageId: id, summary: p?.title || "Untitled" });
  refresh();
}

async function restorePage__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  const p = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!p || !p.trashed_at) return;
  // if the parent is gone/trashed, restore to top level
  const parentOk = p.parent_id ? get("SELECT 1 FROM pages WHERE id = ? AND trashed_at IS NULL", p.parent_id) : true;
  run("UPDATE pages SET trashed_at = NULL, trashed_by = NULL, parent_id = ? WHERE id = ?", parentOk ? p.parent_id : null, id);
  const text = get<{ text: string }>("SELECT text FROM docs WHERE name = ?", `page:${id}`)?.text ?? "";
  indexDoc(p.kind === "row" ? "row" : "page", id, p.title, text);
  record(me.id, "page", id, "trashed", true, false);
  logActivity(me.id, "page.restored", { pageId: id, summary: p.title || "Untitled" });
  refresh();
}

async function deletePageForever__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  if (!get("SELECT 1 FROM pages WHERE id = ? AND trashed_at IS NOT NULL", id)) throw new Error("Move it to Trash first");
  deletePageTree(id);
  refresh();
}

function deletePageTree(id: string) {
  const ids: string[] = [];
  const collect = (pid: string) => {
    ids.push(pid);
    for (const c of all<{ id: string }>("SELECT id FROM pages WHERE parent_id = ?", pid)) collect(c.id);
  };
  collect(id);
  tx(() => {
    for (const pid of ids.reverse()) {
      run("DELETE FROM db_cells WHERE row_id = ? OR property_id IN (SELECT id FROM db_properties WHERE database_id = ?)", pid, pid);
      run("DELETE FROM db_properties WHERE database_id = ?", pid);
      run("DELETE FROM db_views WHERE database_id = ?", pid);
      run("DELETE FROM kb_note_topics WHERE page_id = ?", pid);
      run("DELETE FROM kb_notes WHERE page_id = ?", pid);
      run("DELETE FROM page_permissions WHERE page_id = ?", pid);
      run("DELETE FROM docs WHERE name = ?", `page:${pid}`);
      run("DELETE FROM doc_snapshots WHERE doc_name = ?", `page:${pid}`);
      run("DELETE FROM favorites WHERE target_type IN ('page', 'note') AND target_id = ?", pid);
      run("DELETE FROM search_index WHERE ref_id = ?", pid);
      run("DELETE FROM pages WHERE id = ?", pid);
    }
  });
}

function deleteTaskForever(id: string) {
  tx(() => {
    run("DELETE FROM entry_revisions WHERE entry_id IN (SELECT id FROM entries WHERE task_id = ?)", id);
    run("DELETE FROM entries WHERE task_id = ?", id);
    run("DELETE FROM task_assignees WHERE task_id = ?", id);
    run("UPDATE conversions SET task_id = NULL WHERE task_id = ?", id);
    run("DELETE FROM docs WHERE name = ?", `task:${id}`);
    run("DELETE FROM doc_snapshots WHERE doc_name = ?", `task:${id}`);
    run("DELETE FROM comments WHERE target_type = 'task' AND target_id = ?", id);
    run("DELETE FROM favorites WHERE target_type = 'task' AND target_id = ?", id);
    run("DELETE FROM search_index WHERE ref_id = ?", id);
    run("DELETE FROM tasks WHERE id = ?", id);
  });
}

/** Empties the person's own trash. Other people's deleted things stay, even for an admin. */
async function emptyTrash__impl() {
  const me = await requireMe();
  const { pages, tasks, entries, comments, groups } = myTrash(me);
  for (const id of pages) if (get("SELECT 1 FROM pages WHERE id = ?", id)) deletePageTree(id);
  for (const id of tasks) deleteTaskForever(id);
  for (const id of entries) { run("DELETE FROM entry_revisions WHERE entry_id = ?", id); run("DELETE FROM entries WHERE id = ?", id); }
  for (const id of comments) { run("UPDATE comments SET parent_id = NULL WHERE parent_id = ?", id); run("DELETE FROM comments WHERE id = ?", id); }
  for (const id of groups) {
    run("UPDATE kb_notes SET notebook_id = NULL WHERE notebook_id = ?", id);
    run("DELETE FROM kb_note_topics WHERE topic_id = ?", id);
    run("DELETE FROM kb_groups WHERE id = ?", id);
  }
  setSetting(`trash_emptied:${me.id}`, String(now())); // removed columns, views… stop being listed
  refresh();
}

async function duplicatePage__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "view");
  const p = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!p) throw new Error("Page not found");
  const newId = uid();
  const t = now();
  tx(() => {
    run(
      `INSERT INTO pages (id, parent_id, kind, title, icon, cover, visibility, owner_id, position, full_width, small_text, font, created_by, created_at, updated_by, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      newId, p.parent_id, p.kind, `${p.title || "Untitled"} (copy)`, p.icon, p.cover, p.visibility, me.id, p.position + 0.5,
      p.full_width, p.small_text, p.font, me.id, t, me.id, t,
    );
    const doc = get<{ state: Uint8Array; text: string }>("SELECT state, text FROM docs WHERE name = ?", `page:${id}`);
    if (doc) run("INSERT INTO docs (name, state, text, updated_at) VALUES (?,?,?,?)", `page:${newId}`, doc.state, doc.text, t);
    if (p.kind === "note") {
      run("INSERT INTO kb_notes (page_id, notebook_id, status, image) SELECT ?, notebook_id, status, image FROM kb_notes WHERE page_id = ?", newId, id);
      run("INSERT INTO kb_note_topics (page_id, topic_id) SELECT ?, topic_id FROM kb_note_topics WHERE page_id = ?", newId, id);
    }
    if (p.kind === "database") {
      const map = new Map<string, string>();
      for (const prop of all<any>("SELECT * FROM db_properties WHERE database_id = ?", id)) {
        const nid = uid(); map.set(prop.id, nid);
        run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", nid, newId, prop.name, prop.type, prop.config, prop.position);
      }
      for (const v of all<any>("SELECT * FROM db_views WHERE database_id = ?", id)) {
        let cfg = v.config as string;
        for (const [a, b] of map) cfg = cfg.split(a).join(b);
        run("INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", uid(), newId, v.name, v.type, cfg, v.position);
      }
    }
  });
  logActivity(me.id, "page.created", { pageId: newId, summary: `${p.title || "Untitled"} (copy)` });
  refresh();
  return newId;
}

async function setPagePermission__impl(pageId: string, userId: string, level: Level | null) {
  const me = await requireMe();
  requirePageLevel(pageId, me, "full");
  if (level === null) run("DELETE FROM page_permissions WHERE page_id = ? AND user_id = ?", pageId, userId);
  else run("INSERT INTO page_permissions (page_id, user_id, level) VALUES (?,?,?) ON CONFLICT DO UPDATE SET level = excluded.level", pageId, userId, level);
  refresh();
}

async function pagePermissions__impl(pageId: string) {
  const me = await requireMe();
  requirePageLevel(pageId, me, "view");
  return all<{ user_id: string; level: Level }>("SELECT user_id, level FROM page_permissions WHERE page_id = ?", pageId);
}

async function docSnapshots__impl(kind: "page" | "task", id: string) {
  const me = await requireMe();
  if (kind === "page") requirePageLevel(id, me, "view");
  else if (!canSee("task", id, me)) throw new Error("Not found");
  return all<{ id: number; created_at: number; created_by: string | null; text: string }>(
    "SELECT id, created_at, created_by, substr(text, 1, 4000) AS text FROM doc_snapshots WHERE doc_name = ? ORDER BY created_at DESC LIMIT 200", `${kind === "page" ? "page" : "task"}:${id}`);
}

/** Restores a snapshot by creating a new version: we bump the doc into a fresh Y.Doc with the old content. */
async function restoreSnapshot__impl(kind: "page" | "task", id: string, snapshotId: number) {
  const me = await requireMe();
  const task = kind === "task" ? get<Task>("SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL", id) : undefined;
  if (kind === "page") requirePageLevel(id, me, "edit");
  else if (!task || !taskAccessFor(task, taskAssignees(id), me).edit) throw new Error("You can't edit this task");
  const snap = get<{ state: Uint8Array }>("SELECT state FROM doc_snapshots WHERE id = ? AND doc_name = ?", snapshotId, `${task ? "task" : "page"}:${id}`);
  if (!snap) throw new Error("Version not found");
  // Returned to the client, which replaces the live editor's blocks with these (so it syncs to everyone).
  const blocks = bn().stateToBlocks(new Uint8Array(snap.state));
  if (kind === "page") logActivity(me.id, "page.version_restored", { pageId: id, summary: get<{ title: string }>("SELECT title FROM pages WHERE id = ?", id)?.title ?? "" });
  else if (task && task.kind !== "personal") logActivity(me.id, "task.body_edited", { taskId: id, clientId: task.client_id, summary: task.title });
  return JSON.parse(JSON.stringify(blocks));
}

async function createPageFromTemplate__impl(templateId: string, parentId: string | null) {
  const me = await requireMe();
  const { TEMPLATES } = await import("@/lib/server/templates");
  const tpl = TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new Error("Template not found");
  if (parentId) requirePageLevel(parentId, me, "edit");
  const id = uid();
  const t = now();
  const position = (get<{ p: number }>("SELECT coalesce(max(position),0) AS p FROM pages WHERE parent_id IS ?", parentId)?.p ?? 0) + 1;
  run(
    `INSERT INTO pages (id, parent_id, kind, title, icon, visibility, owner_id, position, created_by, created_at, updated_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, parentId, "page", tpl.title, tpl.icon, "workspace", me.id, position, me.id, t, me.id, t,
  );
  run("INSERT INTO docs (name, state, text, updated_at) VALUES (?,?,?,?)", `page:${id}`, blocksToState(tpl.blocks()), "", t);
  logActivity(me.id, "page.created", { pageId: id, summary: tpl.title, meta: { template: tpl.id } });
  indexDoc("page", id, tpl.title, "");
  refresh();
  return id;
}

export const createPage = undoable(createPage__impl);
export const updatePage = undoable(updatePage__impl);
export const movePage = undoable(movePage__impl);
export const setPrivate = undoable(setPrivate__impl);
export const trashPage = undoable(trashPage__impl);
export const restorePage = undoable(restorePage__impl);
export const emptyTrash = undoable(emptyTrash__impl);
export const deletePageForever = undoable(deletePageForever__impl);
export const duplicatePage = undoable(duplicatePage__impl);
export const setPagePermission = undoable(setPagePermission__impl);
export const pagePermissions = undoable(pagePermissions__impl);
export const docSnapshots = undoable(docSnapshots__impl);
export const restoreSnapshot = undoable(restoreSnapshot__impl);
export const createPageFromTemplate = undoable(createPageFromTemplate__impl);
