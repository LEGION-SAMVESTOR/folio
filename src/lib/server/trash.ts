import { all, get, getSetting } from "../db";
import { atLeast, pageLevel } from "../access";
import { removedRecords } from "../changes";

type Me = { id: string; is_admin: number };

/** What "Empty trash" would delete for good: only things this person deleted themselves and may delete. */
export function myTrash(me: Me) {
  const ids = (sql: string, ...p: string[]) => all<{ id: string }>(sql, ...p).map((r) => r.id);
  return {
    pages: ids("SELECT id FROM pages WHERE trashed_at IS NOT NULL AND trashed_by = ?", me.id).filter((id) => atLeast(pageLevel(id, me), "full") && ownTree(id, me)),
    // the person who deleted a task is its latest "moved to Trash" change; tasks deleted before history existed count for their creator
    tasks: all<{ id: string; created_by: string; by: string | null }>(
      `SELECT t.id, t.created_by, (SELECT c.user_id FROM changes c WHERE c.entity = 'task' AND c.entity_id = t.id AND c.field IN ('trashed','created') ORDER BY c.id DESC LIMIT 1) AS by
       FROM tasks t WHERE t.deleted_at IS NOT NULL AND (t.created_by = ? OR (? = 1 AND t.kind != 'personal'))`, me.id, me.is_admin)
      .filter((t) => (t.by ?? t.created_by) === me.id).map((t) => t.id),
    entries: ids("SELECT e.id FROM entries e JOIN tasks t ON t.id = e.task_id WHERE e.deleted_at IS NOT NULL AND e.deleted_by = ? AND t.deleted_at IS NULL", me.id),
    comments: ids("SELECT id FROM comments WHERE deleted_at IS NOT NULL AND author_id = ?", me.id),
    groups: ids("SELECT id FROM kb_groups WHERE trashed_at IS NOT NULL AND trashed_by = ?", me.id),
    removed: removedRecords(me).filter((r) => r.user_id === me.id && r.at > Number(getSetting(`trash_emptied:${me.id}`, "0"))),
  };
}

/** Deleting a page takes its sub-pages along, so leave it if some of them aren't this person's to delete. */
function ownTree(id: string, me: Me): boolean {
  return all<{ id: string }>("SELECT id FROM pages WHERE parent_id = ?", id).every((c) => atLeast(pageLevel(c.id, me), "full") && ownTree(c.id, me));
}

export type TrashItem = {
  kind: "page" | "task" | "entry" | "comment" | "group" | "removed"; id: string; title: string; icon: string | null; where: string; at: number; by: string | null;
  /** may be deleted for good one at a time */
  erasable: boolean;
};

/** Everything in the trash this person could put back, newest first. */
export function trashItems(me: Me): TrashItem[] {
  const pages = all<{ id: string; title: string; icon: string | null; kind: string; at: number; by: string | null; parent: string | null }>(
    `SELECT p.id, p.title, p.icon, p.kind, p.trashed_at AS at, p.trashed_by AS by, pp.title AS parent FROM pages p LEFT JOIN pages pp ON pp.id = p.parent_id
     WHERE p.trashed_at IS NOT NULL AND (pp.id IS NULL OR pp.trashed_at IS NULL) ORDER BY p.trashed_at DESC LIMIT 500`)
    .filter((p) => atLeast(pageLevel(p.id, me), "full"))
    .map((p): TrashItem => ({ kind: "page", id: p.id, title: p.title || "Untitled", icon: p.icon, at: p.at, by: p.by, erasable: ownTree(p.id, me),
      where: { note: "Note", row: `Row in ${p.parent || "Untitled"}`, database: "Database", page: p.parent ? `Page in ${p.parent}` : "Page" }[p.kind] ?? "Page" }));
  const tasks = all<{ id: string; title: string; number: number; client: string; at: number; by: string | null }>(
    `SELECT t.id, t.title, t.number, c.name AS client, t.deleted_at AS at,
       (SELECT ch.user_id FROM changes ch WHERE ch.entity = 'task' AND ch.entity_id = t.id AND ch.field IN ('trashed','created') ORDER BY ch.id DESC LIMIT 1) AS by
     FROM tasks t JOIN clients c ON c.id = t.client_id
     WHERE t.deleted_at IS NOT NULL AND (t.created_by = ? OR (? = 1 AND t.kind != 'personal')) ORDER BY t.deleted_at DESC LIMIT 300`, me.id, me.is_admin)
    .map((t): TrashItem => ({ kind: "task", id: t.id, title: t.title, icon: null, where: `Task #${t.number} · ${t.client}`, at: t.at, by: t.by, erasable: false }));
  const entries = all<{ id: string; text: string; title: string; at: number; by: string | null }>(
    `SELECT e.id, substr(e.text, 1, 160) AS text, t.title, e.deleted_at AS at, e.deleted_by AS by FROM entries e JOIN tasks t ON t.id = e.task_id
     WHERE e.deleted_at IS NOT NULL AND t.deleted_at IS NULL AND (e.author_id = ? OR t.created_by = ? OR (? = 1 AND t.kind != 'personal')) ORDER BY e.deleted_at DESC LIMIT 200`, me.id, me.id, me.is_admin)
    .map((e): TrashItem => ({ kind: "entry", id: e.id, title: e.text.trim() || "Empty entry", icon: null, where: `Entry on ${e.title}`, at: e.at, by: e.by, erasable: false }));
  const comments = all<{ id: string; body: string; at: number; author: string; target_type: string; target_id: string }>(
    "SELECT id, substr(body, 1, 160) AS body, deleted_at AS at, author_id AS author, target_type, target_id FROM comments WHERE deleted_at IS NOT NULL AND author_id = ? ORDER BY deleted_at DESC LIMIT 200", me.id)
    .map((c): TrashItem => ({ kind: "comment", id: c.id, title: c.body, icon: null, at: c.at, by: c.author, erasable: false,
      where: `Comment on ${get<{ title: string }>(`SELECT title FROM ${c.target_type === "task" ? "tasks" : "pages"} WHERE id = ?`, c.target_id)?.title || "Untitled"}` }));
  const groups = all<{ id: string; kind: string; name: string; icon: string | null; at: number; by: string | null; created_by: string }>(
    "SELECT id, kind, name, icon, trashed_at AS at, trashed_by AS by, created_by FROM kb_groups WHERE trashed_at IS NOT NULL ORDER BY trashed_at DESC")
    .filter((x) => x.created_by === me.id || me.is_admin)
    .map((x): TrashItem => ({ kind: "group", id: x.id, title: x.name, icon: x.icon, where: x.kind === "topic" ? "Topic" : "Notebook", at: x.at, by: x.by, erasable: false }));
  const emptied = Number(getSetting(`trash_emptied:${me.id}`, "0"));
  const removed = removedRecords(me).filter((r) => r.user_id !== me.id || r.at > emptied)
    .map((r): TrashItem => ({ kind: "removed", id: String(r.changeId), title: r.name, icon: null, where: r.where, at: r.at, by: r.user_id, erasable: false }));
  return [...pages, ...tasks, ...entries, ...comments, ...groups, ...removed].sort((a, b) => b.at - a.at);
}
