import { all } from "../db";
import { taskAccess } from "../access";
import type { User } from "../types";
import { getTaskWithMeta, isFavorite, listEntries, viewInfo, type ActivityRow } from "./queries";
import type { CommentRow } from "@/app/actions/social";

/** Everything the task page (and the side panel) shows. Null when the task is gone or private to someone else. */
export function loadTaskPage(id: string, me: User) {
  const r = taskAccess(id, me);
  const task = getTaskWithMeta(id);
  if (!r || !task) return null;
  return {
    task, access: r.access, entries: listEntries(id, r.access.edit),
    comments: all<CommentRow>(
      "SELECT id, parent_id, author_id, body, created_at, edited_at, resolved_at FROM comments WHERE target_type = 'task' AND target_id = ? AND deleted_at IS NULL ORDER BY created_at", id),
    activity: all<ActivityRow>(
      `SELECT a.*, NULL AS client_name, NULL AS client_color, NULL AS task_title, NULL AS task_number, NULL AS page_title, NULL AS page_icon
       FROM activity_log a WHERE a.task_id = ? AND a.action NOT LIKE 'entry.%' AND a.action != 'comment.added' ORDER BY a.at DESC LIMIT 100`, id),
    favorite: isFavorite(me.id, "task", id),
    views: viewInfo("task", id),
  };
}
export type TaskPageData = NonNullable<ReturnType<typeof loadTaskPage>>;
