"use server";
import { undoable } from "@/lib/undoable";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { all, get, now, run, uid } from "@/lib/db";
import { atLeast, pageLevel, taskAccess, taskAssignees } from "@/lib/access";
import { logActivity, notify } from "@/lib/activity";
import { record } from "@/lib/changes";

const refresh = () => revalidatePath("/", "layout");

function targetInfo(type: string, id: string, me: { id: string; is_admin: number }, need: "view" | "comment") {
  if (type === "task") {
    const r = taskAccess(id, me);
    if (!r) throw new Error("Not found");
    return { title: r.task.title, clientId: r.task.client_id, taskId: id, pageId: null as string | null, followers: [r.task.created_by, ...r.assignees] };
  }
  if (type === "page") {
    const lvl = pageLevel(id, me);
    if (!atLeast(lvl, need)) throw new Error("You can't comment on this page");
    const p = get<{ title: string; created_by: string }>("SELECT title, created_by FROM pages WHERE id = ?", id);
    return { title: p?.title || "Untitled", clientId: null, taskId: null, pageId: id, followers: [p?.created_by ?? ""] };
  }
  throw new Error("Bad target");
}

export type CommentRow = { id: string; parent_id: string | null; author_id: string; body: string; created_at: number; edited_at: number | null; resolved_at: number | null };

async function listComments__impl(targetType: string, targetId: string) {
  const me = await requireMe();
  targetInfo(targetType, targetId, me, "view");
  return all<CommentRow>("SELECT id, parent_id, author_id, body, created_at, edited_at, resolved_at FROM comments WHERE target_type = ? AND target_id = ? AND deleted_at IS NULL ORDER BY created_at", targetType, targetId);
}

async function addComment__impl(targetType: string, targetId: string, body: string, parentId?: string | null) {
  const me = await requireMe();
  const info = targetInfo(targetType, targetId, me, "comment");
  const text = body.trim().slice(0, 10_000);
  if (!text) throw new Error("Comment is empty");
  const id = uid();
  run("INSERT INTO comments (id, target_type, target_id, parent_id, author_id, body, created_at) VALUES (?,?,?,?,?,?,?)", id, targetType, targetId, parentId ?? null, me.id, text, now());
  const preview = text.replace(/@\[([^\]]+)\]\(user:[a-z0-9]+\)/g, "@$1").slice(0, 160);
  logActivity(me.id, "comment.added", { taskId: info.taskId, clientId: info.clientId, pageId: info.pageId, summary: preview, meta: { on: info.title } });
  const mentioned = [...text.matchAll(/@\[[^\]]+\]\(user:([a-z0-9]+)\)/g)].map((m) => m[1]);
  notify(mentioned, me.id, { kind: "mention", targetType, targetId, title: `${me.name} mentioned you on “${info.title}”`, body: preview });
  const threadPeople = parentId ? all<{ author_id: string }>("SELECT author_id FROM comments WHERE id = ? OR parent_id = ?", parentId, parentId).map((r) => r.author_id) : [];
  notify([...info.followers, ...threadPeople].filter((u) => !mentioned.includes(u)), me.id, { kind: "comment", targetType, targetId, title: `${me.name} commented on “${info.title}”`, body: preview });
  refresh();
  return id;
}

async function resolveComment__impl(id: string, resolved: boolean) {
  const me = await requireMe();
  const c = get<{ target_type: string; target_id: string }>("SELECT target_type, target_id FROM comments WHERE id = ?", id);
  if (!c) return;
  targetInfo(c.target_type, c.target_id, me, "comment");
  run("UPDATE comments SET resolved_at = ? WHERE id = ?", resolved ? now() : null, id);
  refresh();
}

async function deleteComment__impl(id: string) {
  const me = await requireMe();
  const c = get<{ author_id: string }>("SELECT author_id FROM comments WHERE id = ?", id);
  if (!c || (c.author_id !== me.id && !me.is_admin)) throw new Error("Only the author can delete a comment");
  run("UPDATE comments SET deleted_at = ? WHERE id = ?", now(), id);
  record(me.id, "comment", id, "trashed", false, true);
  refresh();
}

async function markNotificationsRead__impl(ids: string[] | "all") {
  const me = await requireMe();
  if (ids === "all") run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", now(), me.id);
  else for (const id of ids) run("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?", now(), id, me.id);
  refresh();
}

async function toggleFavorite__impl(targetType: string, targetId: string) {
  const me = await requireMe();
  const exists = get("SELECT 1 FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?", me.id, targetType, targetId);
  if (exists) run("DELETE FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?", me.id, targetType, targetId);
  else run("INSERT INTO favorites (user_id, target_type, target_id, position) VALUES (?,?,?,?)", me.id, targetType, targetId, now());
  refresh();
  return !exists;
}

async function addReminder__impl(targetType: string, targetId: string, title: string, remindAt: number) {
  const me = await requireMe();
  run("INSERT INTO reminders (id, user_id, target_type, target_id, title, remind_at) VALUES (?,?,?,?,?,?)", uid(), me.id, targetType, targetId, title.slice(0, 200), remindAt);
  return true;
}

async function followers__impl(taskId: string) {
  await requireMe();
  return taskAssignees(taskId);
}

export const listComments = undoable(listComments__impl);
export const addComment = undoable(addComment__impl);
export const resolveComment = undoable(resolveComment__impl);
export const deleteComment = undoable(deleteComment__impl);
export const markNotificationsRead = undoable(markNotificationsRead__impl);
export const toggleFavorite = undoable(toggleFavorite__impl);
export const addReminder = undoable(addReminder__impl);
export const followers = undoable(followers__impl);
