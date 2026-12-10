// Access rules. Used by server actions, API routes and the collaboration server.
import { all, get } from "./db";
import { LEVEL_RANK, type Level, type Page, type Task, type User, type Entry } from "./types";

export type TaskAccess = {
  view: boolean;
  edit: boolean;    // edit fields/body, add entries: creator, assignees, admins
  manage: boolean;  // reassign, delete, move client: creator, admins
  role: "admin" | "creator" | "assignee" | "viewer";
};

export function taskAccessFor(task: Pick<Task, "created_by"> & { kind?: string }, assignees: string[], user: Pick<User, "id" | "is_admin">): TaskAccess {
  const isCreator = task.created_by === user.id;
  // personal to-dos: only their owner can see them (admins included)
  if (task.kind === "personal") {
    return { view: isCreator, edit: isCreator, manage: isCreator, role: isCreator ? "creator" : "viewer" };
  }
  const isAssignee = assignees.includes(user.id);
  const isAdmin = !!user.is_admin;
  return {
    view: true,
    edit: isCreator || isAssignee || isAdmin,
    manage: isCreator || isAdmin,
    role: isCreator ? "creator" : isAssignee ? "assignee" : isAdmin ? "admin" : "viewer",
  };
}

export function taskAssignees(taskId: string): string[] {
  return all<{ user_id: string }>("SELECT user_id FROM task_assignees WHERE task_id = ?", taskId).map((r) => r.user_id);
}

export function taskAccess(taskId: string, user: Pick<User, "id" | "is_admin">): { task: Task; access: TaskAccess; assignees: string[] } | null {
  const task = get<Task>("SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL", taskId);
  if (!task) return null;
  const assignees = taskAssignees(taskId);
  const access = taskAccessFor(task, assignees, user);
  if (!access.view) return null; // someone else's personal to-do
  return { task, access, assignees };
}

/** Entry edit: only its author (not admins, not the task creator), while they can still edit the task. The original time is never changed. */
export function canEditEntry(entry: Pick<Entry, "author_id" | "deleted_at">, access: TaskAccess, user: Pick<User, "id">) {
  return !entry.deleted_at && access.edit && entry.author_id === user.id;
}
/** Entry hide/delete: the author, the task creator, or an admin. */
export function canDeleteEntry(entry: Pick<Entry, "author_id" | "deleted_at">, access: TaskAccess, user: Pick<User, "id">) {
  return !entry.deleted_at && (entry.author_id === user.id || access.manage);
}

// ---------- pages (Notion-style sharing with inheritance) ----------

type PageLite = Pick<Page, "id" | "parent_id" | "visibility" | "owner_id" | "created_by">;

export function pageLevel(pageId: string, user: Pick<User, "id" | "is_admin">): Level {
  let cur = get<PageLite>("SELECT id, parent_id, visibility, owner_id, created_by FROM pages WHERE id = ?", pageId);
  if (!cur) return "none";
  if (user.is_admin) return "full";
  let explicit: Level | null = null;
  let everyone: Level | null = null;
  let guard = 0;
  let root: PageLite = cur;
  while (cur && guard++ < 100) {
    if (cur.owner_id === user.id || cur.created_by === user.id) {
      if (cur.visibility === "private" || !cur.parent_id) return "full";
    }
    if (explicit === null) {
      const p = get<{ level: Level }>("SELECT level FROM page_permissions WHERE page_id = ? AND user_id = ?", cur.id, user.id);
      if (p) explicit = p.level;
    }
    if (everyone === null) {
      const p = get<{ level: Level }>("SELECT level FROM page_permissions WHERE page_id = ? AND user_id = '*'", cur.id);
      if (p) everyone = p.level;
    }
    root = cur;
    cur = cur.parent_id ? get<PageLite>("SELECT id, parent_id, visibility, owner_id, created_by FROM pages WHERE id = ?", cur.parent_id) : undefined;
  }
  if (root.visibility === "private") {
    if (root.owner_id === user.id) return "full";
    return explicit ?? "none";
  }
  if (explicit) return explicit;
  return everyone ?? "full"; // workspace pages: everyone has full access unless restricted
}

export const atLeast = (have: Level, need: Level) => LEVEL_RANK[have] >= LEVEL_RANK[need];

export function requirePageLevel(pageId: string, user: Pick<User, "id" | "is_admin">, need: Level) {
  const lvl = pageLevel(pageId, user);
  if (!atLeast(lvl, need)) throw new Error("You don't have access to do that on this page");
  return lvl;
}

/** Access for a collaborative document name ("page:<id>" or "task:<id>"). */
export function docAccess(docName: string, user: Pick<User, "id" | "is_admin">): "none" | "read" | "write" {
  const [kind, id] = docName.split(":");
  if (kind === "task") {
    const t = taskAccess(id, user);
    if (!t) return "none";
    return t.access.edit ? "write" : "read";
  }
  if (kind === "page") {
    const page = get<{ locked: number; trashed_at: number | null }>("SELECT locked, trashed_at FROM pages WHERE id = ?", id);
    if (!page) return "none";
    const lvl = pageLevel(id, user);
    if (lvl === "none") return "none";
    if (page.trashed_at || page.locked) return "read";
    return atLeast(lvl, "edit") ? "write" : "read";
  }
  return "none";
}
