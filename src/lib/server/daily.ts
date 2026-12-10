import { all, get, now, run, tx, uid } from "../db";
import { weekday } from "../time";
import { logActivity } from "../activity";
import { indexDoc } from "../search";
import { loadStatuses } from "./workconf";
import { statusesFor } from "../workcfg";

type Template = { id: string; team: string | null; client_id: string; title: string; kind: string; assignees: string; weekdays: string; last_day: string | null; created_by: string | null };

/**
 * Recurring daily tasks (replaces the sheet's "Daily Tasks" tab): each active template creates one task
 * on the days it runs. Safe to call repeatedly — a template creates at most one task per day.
 */
export function spawnDailyTasks(day: string): number {
  const iso = String(weekday(day) || 7);
  const due = all<Template>("SELECT * FROM daily_templates WHERE active = 1 AND (last_day IS NULL OR last_day < ?)", day)
    .filter((t) => t.weekdays.includes(iso));
  let n = 0;
  const statuses = loadStatuses();
  for (const t of due) {
    tx(() => {
      // re-check inside the transaction so two ticks can't both create it
      if (get("SELECT 1 FROM daily_templates WHERE id = ? AND last_day = ?", t.id, day)) return;
      const creator = t.created_by ?? get<{ id: string }>("SELECT id FROM users WHERE is_admin = 1 ORDER BY created_at LIMIT 1")?.id;
      run("UPDATE daily_templates SET last_day = ? WHERE id = ?", day, t.id);
      if (!creator || t.kind === "conversion") return; // conversion templates only prompt the conversion log
      const id = uid();
      const ts = now();
      const number = (get<{ n: number }>("SELECT coalesce(max(number),0) AS n FROM tasks")?.n ?? 0) + 1;
      const status = statusesFor(statuses, t.team)[0]?.id ?? "to_be_started";
      run(
        `INSERT INTO tasks (id, number, client_id, title, status, priority, tags, created_by, created_at, updated_at, team, kind, start_date, due_date, status_changed_at, template_id)
         VALUES (?,?,?,?,?,'medium','[]',?,?,?,?,'task',?,?,?,?)`,
        id, number, t.client_id, t.title, status, creator, ts, ts, t.team, day, day, ts, t.id,
      );
      const assignees: string[] = JSON.parse(t.assignees || "[]");
      for (const a of assignees) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, a);
      logActivity(creator, "task.created", { taskId: id, clientId: t.client_id, summary: t.title, meta: { daily: true, team: t.team } });
      indexDoc("task", id, t.title, "");
      n++;
    });
  }
  return n;
}
