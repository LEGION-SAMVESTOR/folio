import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { all, get } from "@/lib/db";
import { taskAccess } from "@/lib/access";
import { getTaskWithMeta, isFavorite, listEntries, viewInfo } from "@/lib/server/queries";
import { recordView } from "@/lib/activity";
import type { ActivityRow } from "@/lib/server/queries";
import type { CommentRow } from "@/app/actions/social";
import { TaskDetail } from "./TaskDetail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", id);
  return { title: t?.title ?? "Task" };
}

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  const r = taskAccess(id, me);
  const task = getTaskWithMeta(id);
  if (!r || !task) notFound();
  recordView("task", id, me.id);
  const entries = listEntries(id, r.access.edit);
  const comments = all<CommentRow>(
    "SELECT id, parent_id, author_id, body, created_at, edited_at, resolved_at FROM comments WHERE target_type = 'task' AND target_id = ? AND deleted_at IS NULL ORDER BY created_at", id);
  const activity = all<ActivityRow>(
    `SELECT a.*, NULL AS client_name, NULL AS client_color, NULL AS task_title, NULL AS task_number, NULL AS page_title, NULL AS page_icon
     FROM activity_log a WHERE a.task_id = ? AND a.action NOT LIKE 'entry.%' AND a.action != 'comment.added' ORDER BY a.at DESC LIMIT 100`, id);
  return (
    <TaskDetail
      task={task}
      access={r.access}
      entries={entries}
      comments={comments}
      activity={activity}
      favorite={isFavorite(me.id, "task", id)}
      views={viewInfo("task", id)}
    />
  );
}
