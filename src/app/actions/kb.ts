"use server";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { undoable } from "@/lib/undoable";
import { get, now, run, tx, uid } from "@/lib/db";
import { requirePageLevel } from "@/lib/access";
import { logActivity } from "@/lib/activity";
import { noteTopics, record } from "@/lib/changes";
import { indexDoc } from "@/lib/search";
import { isHex } from "@/lib/appearance";
import { NOTE_STATUSES, PALETTE, type NoteStatus, type Page } from "@/lib/types";

const refresh = () => revalidatePath("/", "layout");
type Kind = "notebook" | "topic";
type Group = { id: string; kind: Kind; name: string; icon: string | null; color: string; created_by: string; trashed_at: number | null };

const liveGroup = (id: string, kind?: Kind) => {
  const g = get<Group>("SELECT * FROM kb_groups WHERE id = ? AND trashed_at IS NULL", id);
  if (!g || (kind && g.kind !== kind)) throw new Error(kind === "topic" ? "That topic no longer exists" : "That notebook no longer exists");
  return g;
};

async function createNote__impl(input: { notebookId?: string | null; topicId?: string | null; status?: NoteStatus }) {
  const me = await requireMe();
  if (input.notebookId) liveGroup(input.notebookId, "notebook");
  if (input.topicId) liveGroup(input.topicId, "topic");
  const status = NOTE_STATUSES.some((s) => s.id === input.status) ? input.status! : "inbox";
  const id = uid();
  const t = now();
  tx(() => {
    run("INSERT INTO pages (id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,'note','','workspace',?,0,?,?,?,?)", id, me.id, me.id, t, me.id, t);
    run("INSERT INTO kb_notes (page_id, notebook_id, status) VALUES (?,?,?)", id, input.notebookId ?? null, status);
    if (input.topicId) run("INSERT INTO kb_note_topics (page_id, topic_id) VALUES (?,?)", id, input.topicId);
  });
  logActivity(me.id, "page.created", { pageId: id, summary: "Untitled", meta: { note: true } });
  indexDoc("page", id, "", "");
  refresh();
  return id;
}

async function updateNote__impl(id: string, patch: { status?: NoteStatus; notebook_id?: string | null; topics?: string[]; archived?: boolean }) {
  const me = await requireMe();
  requirePageLevel(id, me, "edit");
  const page = get<Page>("SELECT * FROM pages WHERE id = ?", id);
  const n = get<{ status: string; notebook_id: string | null; archived_at: number | null }>("SELECT * FROM kb_notes WHERE page_id = ?", id);
  if (!page || !n) throw new Error("Note not found");
  if (page.trashed_at) throw new Error("This note is in Trash");
  if (page.locked) throw new Error("This note is locked");
  tx(() => {
    if (patch.status !== undefined) {
      if (!NOTE_STATUSES.some((s) => s.id === patch.status)) throw new Error("Unknown status");
      run("UPDATE kb_notes SET status = ? WHERE page_id = ?", patch.status, id);
      record(me.id, "page", id, "kb_status", n.status, patch.status);
    }
    if (patch.notebook_id !== undefined) {
      if (patch.notebook_id) liveGroup(patch.notebook_id, "notebook");
      run("UPDATE kb_notes SET notebook_id = ? WHERE page_id = ?", patch.notebook_id || null, id);
      record(me.id, "page", id, "notebook_id", n.notebook_id, patch.notebook_id || null);
    }
    if (patch.topics !== undefined) {
      const before = noteTopics(id);
      run("DELETE FROM kb_note_topics WHERE page_id = ?", id);
      for (const x of new Set(patch.topics)) { liveGroup(x, "topic"); run("INSERT INTO kb_note_topics (page_id, topic_id) VALUES (?,?)", id, x); }
      record(me.id, "page", id, "topics", before, noteTopics(id));
    }
    if (patch.archived !== undefined) {
      run("UPDATE kb_notes SET archived_at = ? WHERE page_id = ?", patch.archived ? now() : null, id);
      record(me.id, "page", id, "archived", !!n.archived_at, patch.archived);
    }
  });
  refresh();
}

const groupName = (kind: Kind, v: string, except = "") => {
  const name = v.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) throw new Error("Give it a name");
  if (get("SELECT 1 FROM kb_groups WHERE kind = ? AND lower(name) = lower(?) AND id != ? AND trashed_at IS NULL", kind, name, except)) throw new Error(`There's already a ${kind} called “${name}”`);
  return name;
};
const groupIcon = (v: string | null | undefined) => (v ? [...v.trim()].slice(0, 2).join("") || null : null);

async function createGroup__impl(kind: Kind, input: { name: string; icon?: string | null; color?: string }) {
  const me = await requireMe();
  if (kind !== "notebook" && kind !== "topic") throw new Error("Unknown kind");
  const id = uid();
  run("INSERT INTO kb_groups (id, kind, name, icon, color, created_by, created_at) VALUES (?,?,?,?,?,?,?)",
    id, kind, groupName(kind, input.name), groupIcon(input.icon), isHex(input.color ?? "") ? input.color! : PALETTE[Math.floor(Math.random() * PALETTE.length)], me.id, now());
  refresh();
  return id;
}

async function updateGroup__impl(id: string, patch: { name?: string; icon?: string | null; color?: string }) {
  const me = await requireMe();
  const g = liveGroup(id);
  const next = {
    name: patch.name !== undefined ? groupName(g.kind, patch.name, id) : g.name,
    icon: patch.icon !== undefined ? groupIcon(patch.icon) : g.icon,
    color: patch.color !== undefined && isHex(patch.color) ? patch.color : g.color,
  };
  run("UPDATE kb_groups SET name = ?, icon = ?, color = ? WHERE id = ?", next.name, next.icon, next.color, id);
  for (const k of ["name", "icon", "color"] as const) record(me.id, "kbgroup", id, k, g[k], next[k]);
  refresh();
}

function ownGroup(id: string, me: { id: string; is_admin: number }) {
  const g = get<Group>("SELECT * FROM kb_groups WHERE id = ?", id);
  if (!g) throw new Error("It no longer exists");
  if (g.created_by !== me.id && !me.is_admin) throw new Error("Only the person who made it or an admin can do that");
  return g;
}

/** The notes inside stay where they are; they just lose this notebook or topic until it's restored. */
async function trashGroup__impl(id: string) {
  const me = await requireMe();
  if (ownGroup(id, me).trashed_at) return;
  run("UPDATE kb_groups SET trashed_at = ?, trashed_by = ? WHERE id = ?", now(), me.id, id);
  record(me.id, "kbgroup", id, "trashed", false, true);
  refresh();
}

async function restoreGroup__impl(id: string) {
  const me = await requireMe();
  if (!ownGroup(id, me).trashed_at) return;
  run("UPDATE kb_groups SET trashed_at = NULL, trashed_by = NULL WHERE id = ?", id);
  record(me.id, "kbgroup", id, "trashed", true, false);
  refresh();
}

export const createNote = undoable(createNote__impl);
export const updateNote = undoable(updateNote__impl);
export const createGroup = undoable(createGroup__impl);
export const updateGroup = undoable(updateGroup__impl);
export const trashGroup = undoable(trashGroup__impl);
export const restoreGroup = undoable(restoreGroup__impl);
