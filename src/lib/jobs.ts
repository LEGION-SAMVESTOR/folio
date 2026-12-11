import { all, get, getSetting, now, run, setSetting } from "./db";
import { makeBackup, listBackups } from "./backup";
import { notify } from "./activity";
import { TIMEZONE } from "./config";
import { addDays, dayKey, timeOfDay, weekday } from "./time";
import { spawnDailyTasks } from "./server/daily";
import { archiveCheckin, checkinTasks } from "./server/checkins";
import { enabledTeams } from "./server/workconf";
import { reviewConfig, reviewPeople } from "./server/review";
import { writeSnapshotFiles } from "./server/checkinSnapshot";
import { runOverdueRules } from "./server/automations";
import { runJob, sendHealthAlerts } from "./health";

const g = globalThis as unknown as { __folioJobs?: boolean };

export function startJobs() {
  if (g.__folioJobs) return;
  g.__folioJobs = true;
  setInterval(tick, 60_000);
  setTimeout(tick, 5_000);
}

function tick() {
  runJob("Backups", backups);
  runJob("Reminders", reminders);
  runJob("Due-today notices", dueToday);
  runJob("Check-in review reminder", reviewReminder);
  runJob("Daily tasks", dailyTasks);
  runJob("Automations", runOverdueRules);
  runJob("Evening check-in archive", autoArchive);
  runJob("Check-in text copies", snapshotFiles);
  runJob("Health alerts", health);
}

/** Every 5 minutes, once everything has had a moment to start. */
let lastHealth = 0;
function health() {
  if (now() - lastHealth < 5 * 60_000 || process.uptime() < 60) return;
  lastHealth = now();
  sendHealthAlerts();
}

/** Every 5 minutes: latest check-ins as text files in data/checkins-latest (readable even if the app is down). */
let lastSnapshot = 0;
function snapshotFiles() {
  if (now() - lastSnapshot < 5 * 60_000) return;
  lastSnapshot = now();
  writeSnapshotFiles();
}

function backups() {
  const list = listBackups();
  const lastHourly = list.find((b) => b.kind === "hourly")?.created_at ?? 0;
  const lastDaily = list.find((b) => b.kind === "daily")?.created_at ?? 0;
  const t = now();
  if (dayKey(lastDaily, TIMEZONE) !== dayKey(t, TIMEZONE)) makeBackup("daily");
  else if (t - lastHourly > 60 * 60_000) makeBackup("hourly");
}

function reminders() {
  const due = all<{ id: string; user_id: string; target_type: string; target_id: string; title: string }>(
    "SELECT * FROM reminders WHERE sent_at IS NULL AND remind_at <= ?", now());
  for (const r of due) {
    notify([r.user_id], null, { kind: "reminder", targetType: r.target_type, targetId: r.target_id, title: `Reminder: ${r.title}` });
    run("UPDATE reminders SET sent_at = ? WHERE id = ?", now(), r.id);
  }
}

/** Once a day after 9:30 local time: tell assignees what's due today. */
function dueToday() {
  const t = now();
  const today = dayKey(t, TIMEZONE);
  if (getSetting("due_notified_day") === today) return;
  const hm = timeOfDay(t, TIMEZONE);
  const [h, rest] = hm.split(":");
  const hour = (Number(h) % 12) + (hm.endsWith("PM") ? 12 : 0);
  if (hour < 9 || (hour === 9 && Number(rest.slice(0, 2)) < 30)) return;
  setSetting("due_notified_day", today);
  const rows = all<{ id: string; title: string; user_id: string }>(
    `SELECT t.id, t.title, a.user_id FROM tasks t JOIN task_assignees a ON a.task_id = t.id
     WHERE t.deleted_at IS NULL AND t.status NOT IN ('done','cancelled') AND t.kind != 'personal' AND t.due_date = ?`, today);
  for (const r of rows) notify([r.user_id], null, { kind: "reminder", targetType: "task", targetId: r.id, title: `Due today: ${r.title}` });
  void get;
}

/** Once a day at the team's review time: an inbox reminder for everyone who hasn't confirmed their tasks. */
function reviewReminder() {
  const t = now();
  const today = dayKey(t, TIMEZONE);
  const { time, days } = reviewConfig();
  if (!time || !days.includes(weekday(today)) || getSetting("review_notified_day") === today) return;
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
  if (clock < time) return;
  setSetting("review_notified_day", today);
  const ids = reviewPeople(today).filter((p) => !p.confirmedAt).map((p) => p.id);
  notify(ids, null, { kind: "review", targetType: "checkins", title: "Time to review your tasks for today's check-in" });
}

function localHour(t: number): number {
  const hm = timeOfDay(t, TIMEZONE);
  const [h] = hm.split(":");
  return (Number(h) % 12) + (hm.endsWith("PM") ? 12 : 0);
}

/** Recurring daily tasks: created once per day, from 6 AM. */
function dailyTasks() {
  const t = now();
  if (localHour(t) < 6) return;
  const n = spawnDailyTasks(dayKey(t, TIMEZONE));
  if (n) console.log(`[jobs] created ${n} daily task(s)`);
}

/**
 * Daily check-in archive (replaces the sheet's Master Sheet + archive scripts).
 * From 7 PM it archives today for every team; it also catches up yesterday if the PC was off.
 * Re-archiving keeps versions and only adds one when the text changed.
 */
function autoArchive() {
  const t = now();
  const today = dayKey(t, TIMEZONE);
  const yesterday = addDays(today, -1);
  const days = localHour(t) >= 19 ? [yesterday, today] : [yesterday];
  for (const day of days) {
    const key = `archived_${day}`;
    // today: refresh every hour after 7 PM; yesterday: once
    const last = Number(getSetting(key, "0"));
    if (day === yesterday && last) continue;
    if (day === today && t - last < 60 * 60_000) continue;
    for (const team of enabledTeams()) if (checkinTasks(team, day).length) archiveCheckin(team, day, { source: "auto" });
    // the archive was already in use before that day, so it was missed rather than not started yet
    if (day === yesterday && get("SELECT 1 FROM settings WHERE key LIKE 'archived_%' AND key < ?", key)) setSetting("archive_late", JSON.stringify({ day, at: t }));
    setSetting(key, String(t));
  }
}
