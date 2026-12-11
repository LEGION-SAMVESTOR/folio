import { dayKey } from "./time";

/** Statuses where the task is waiting on someone else, so it may sit longer before the age turns amber / red. */
const WAITING = new Set(["hold", "paused", "confirmation", "preview_sent", "message_sent"]);

export type TaskAge = { days: number; level: "fresh" | "amber" | "red" };

/** How long an open task has been in its current status, in calendar days. Null when closed or changed today. */
export function taskAge(t: { status: string; status_changed_at: number | null; created_at: number }, kind: string, tz: string, at = Date.now()): TaskAge | null {
  if (kind !== "open") return null;
  const day = (ms: number) => Date.parse(dayKey(ms, tz) + "T00:00:00Z");
  const days = Math.round((day(at) - day(t.status_changed_at ?? t.created_at)) / 86_400_000);
  if (days < 1) return null;
  const [amber, red] = WAITING.has(t.status) ? [14, 30] : [7, 14];
  return { days, level: days >= red ? "red" : days >= amber ? "amber" : "fresh" };
}
