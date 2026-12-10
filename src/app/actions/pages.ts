"use server";
import { safe } from "@/lib/safe-action";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { all, get, now, run, tx, uid } from "@/lib/db";
import { atLeast, pageLevel, requirePageLevel } from "@/lib/access";
import { logActivity } from "@/lib/activity";
import { indexDoc, unindex } from "@/lib/search";
import type { Level, Page } from "@/lib/types";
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
  run("UPDATE pages SET parent_id = ?, position = ?, updated_at = ? WHERE id = ?", parentId, position, now(), id);
  refresh();
}

async function setPrivate__impl(id: string, isPrivate: boolean) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  run("UPDATE pages SET visibility = ?, parent_id = CASE WHEN ? THEN NULL ELSE parent_id END, owner_id = COALESCE(owner_id, ?) WHERE id = ?",
    isPrivate ? "private" : "workspace", isPrivate ? 1 : 0, me.id, id);
  refresh();
}

async function trashPage__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  const p = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  run("UPDATE pages SET trashed_at = ?, trashed_by = ? WHERE id = ?", now(), me.id, id);
  unindex("page", id);
  logActivity(me.id, "page.trashed", { pageId: id, summary: p?.title || "Untitled" });
  refresh();
}

async function restorePage__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
  const p = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  if (!p) return;
  // if the parent is gone/trashed, restore to top level
  const parentOk = p.parent_id ? get("SELECT 1 FROM pages WHERE id = ? AND trashed_at IS NULL", p.parent_id) : true;
  run("UPDATE pages SET trashed_at = NULL, trashed_by = NULL, parent_id = ? WHERE id = ?", parentOk ? p.parent_id : null, id);
  const text = get<{ text: string }>("SELECT text FROM docs WHERE name = ?", `page:${id}`)?.text ?? "";
  indexDoc("page", id, p.title, text);
  logActivity(me.id, "page.restored", { pageId: id, summary: p.title || "Untitled" });
  refresh();
}

async function deletePageForever__impl(id: string) {
  const me = await requireMe();
  requirePageLevel(id, me, "full");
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
      run("DELETE FROM page_permissions WHERE page_id = ?", pid);
      run("DELETE FROM docs WHERE name = ?", `page:${pid}`);
      run("DELETE FROM doc_snapshots WHERE doc_name = ?", `page:${pid}`);
      run("DELETE FROM favorites WHERE target_type = 'page' AND target_id = ?", pid);
      run("DELETE FROM search_index WHERE ref_id = ?", pid);
      run("DELETE FROM pages WHERE id = ?", pid);
    }
  });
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

async function pageSnapshots__impl(pageId: string) {
  const me = await requireMe();
  requirePageLevel(pageId, me, "view");
  return all<{ id: number; created_at: number; created_by: string | null; text: string }>(
    "SELECT id, created_at, created_by, substr(text, 1, 4000) AS text FROM doc_snapshots WHERE doc_name = ? ORDER BY created_at DESC LIMIT 200", `page:${pageId}`);
}

/** Restores a snapshot by creating a new version: we bump the doc into a fresh Y.Doc with the old content. */
async function restoreSnapshot__impl(pageId: string, snapshotId: number) {
  const me = await requireMe();
  requirePageLevel(pageId, me, "edit");
  const snap = get<{ state: Uint8Array }>("SELECT state FROM doc_snapshots WHERE id = ? AND doc_name = ?", snapshotId, `page:${pageId}`);
  if (!snap) throw new Error("Version not found");
  // Returned to the client, which replaces the live editor's blocks with these (so it syncs to everyone).
  const blocks = bn().stateToBlocks(new Uint8Array(snap.state));
  logActivity(me.id, "page.version_restored", { pageId, summary: get<{ title: string }>("SELECT title FROM pages WHERE id = ?", pageId)?.title ?? "" });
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

export const createPage = safe(createPage__impl);
export const updatePage = safe(updatePage__impl);
export const movePage = safe(movePage__impl);
export const setPrivate = safe(setPrivate__impl);
export const trashPage = safe(trashPage__impl);
export const restorePage = safe(restorePage__impl);
export const deletePageForever = safe(deletePageForever__impl);
export const duplicatePage = safe(duplicatePage__impl);
export const setPagePermission = safe(setPagePermission__impl);
export const pagePermissions = safe(pagePermissions__impl);
export const pageSnapshots = safe(pageSnapshots__impl);
export const restoreSnapshot = safe(restoreSnapshot__impl);
export const createPageFromTemplate = safe(createPageFromTemplate__impl);
