import { all, get, getSetting, now, run } from "../db";
import { TIMEZONE } from "../config";
import { dayRange } from "../time";
import { shownByDefault } from "../workcfg";
import { loadStatuses } from "./workconf";

/** Team-wide review time ("16:30", 24-hour; null = off) and weekdays (0 = Sunday). Set in Admin → Work setup. */
export function reviewConfig(): { time: string | null; days: number[] } {
  const time = getSetting("review_time", "16:30");
  let days = [1, 2, 3, 4, 5, 6];
  try { const v = JSON.parse(getSetting("review_days", "")); if (Array.isArray(v)) days = v; } catch { /* default */ }
  return { time: /^\d\d:\d\d$/.test(time) ? time : null, days };
}

export function confirmedAt(userId: string, day: string): number | null {
  return get<{ confirmed_at: number }>("SELECT confirmed_at FROM checkin_reviews WHERE user_id = ? AND day = ?", userId, day)?.confirmed_at ?? null;
}
export function confirmDay(userId: string, day: string) {
  run("INSERT INTO checkin_reviews (user_id, day, confirmed_at) VALUES (?,?,?) ON CONFLICT DO UPDATE SET confirmed_at = excluded.confirmed_at", userId, day, now());
}

// (also used by the background jobs, which can't load the server-only query helpers)
/** Everyone who has something to review (or already confirmed) that day. */
export function reviewPeople(day: string): { id: string; confirmedAt: number | null }[] {
  const statuses = loadStatuses();
  const [from] = dayRange(day, TIMEZONE);
  const tasks = all<{ status: string; done_date: string | null; completed_at: number | null; created_by: string; people: string | null }>(
    `SELECT t.status, t.done_date, t.completed_at, t.created_by, (SELECT group_concat(user_id) FROM task_assignees a WHERE a.task_id = t.id) AS people
     FROM tasks t WHERE t.deleted_at IS NULL AND t.kind != 'personal' AND t.status NOT IN ('hold', 'paused')`);
  const busy = new Set(tasks.filter((t) => shownByDefault(t, statuses, day, from)).flatMap((t) => t.people ? t.people.split(",") : [t.created_by]));
  return all<{ id: string }>("SELECT id FROM users WHERE active = 1 ORDER BY name")
    .map((u) => ({ id: u.id, confirmedAt: confirmedAt(u.id, day) }))
    .filter((u) => u.confirmedAt || busy.has(u.id));
}
