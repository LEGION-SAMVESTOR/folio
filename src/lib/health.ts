// System health: what went wrong, whether the background jobs run, and the alerts sent to the admins' Inbox.
import fs from "node:fs";
import { all, get, getSetting, now, run, setSetting } from "./db";
import { listBackups } from "./backup";
import { notify } from "./activity";
import { DATA_DIR, TIMEZONE } from "./config";
import { dayKey, dateTime, timeOfDay } from "./time";

export type JobState = { okAt: number | null; failedAt: number | null; error: string | null; fails: number };
export type Issue = { key: string; level: "bad" | "warn"; title: string; detail: string };
export type Problem = { id: number; source: string; message: string; detail: string; count: number; first_at: number; last_at: number };

const g = globalThis as unknown as {
  __folioJobState?: Map<string, JobState>;
  __folioSeen?: Map<string, number>;
  __folioReport?: (source: string, e: unknown, detail?: string) => void;
};
const jobs = (g.__folioJobState ??= new Map());
const seen = (g.__folioSeen ??= new Map());

/** Writes a problem down for the Health page. The same problem again only raises its count. Never throws. */
export function reportProblem(source: string, e: unknown, detail = "") {
  try {
    const err = e as { message?: string; stack?: string } | undefined;
    const message = String(err?.message ?? e ?? "Unknown problem").replace(/\s+/g, " ").trim().slice(0, 300) || "Unknown problem";
    const more = (detail + (err?.stack ? `\n${err.stack}` : "")).trim().slice(0, 2000);
    const t = now();
    run(`INSERT INTO problems (source, message, detail, first_at, last_at) VALUES (?,?,?,?,?)
         ON CONFLICT(source, message) DO UPDATE SET count = CASE WHEN cleared_at IS NULL THEN count + 1 ELSE 1 END,
           first_at = CASE WHEN cleared_at IS NULL THEN first_at ELSE excluded.first_at END,
           last_at = excluded.last_at, detail = excluded.detail, cleared_at = NULL`, source, message, more, t, t);
    run("DELETE FROM problems WHERE id NOT IN (SELECT id FROM problems ORDER BY last_at DESC LIMIT 200)");
  } catch { /* the log itself must never break anything */ }
}
g.__folioReport = reportProblem; // for code that can't import the database (server actions, Next's error hook)

export function problems(): Problem[] {
  return all<Problem>("SELECT id, source, message, detail, count, first_at, last_at FROM problems WHERE cleared_at IS NULL ORDER BY last_at DESC LIMIT 100");
}

/** Runs one background job and remembers how it went. A job that keeps failing doesn't stop the others. */
export function runJob(name: string, fn: () => void) {
  const s = jobs.get(name) ?? { okAt: null, failedAt: null, error: null, fails: 0 };
  // after a failure, wait a while before trying again (1 minute, then 5)
  if (s.fails && s.failedAt && now() - s.failedAt < (s.fails > 1 ? 5 * 60_000 : 60_000)) return;
  try {
    fn();
    jobs.set(name, { okAt: now(), failedAt: s.failedAt, error: null, fails: 0 });
  } catch (e) {
    console.error(`[jobs] ${name}`, e);
    jobs.set(name, { okAt: s.okAt, failedAt: now(), error: (e as Error)?.message ?? String(e), fails: s.fails + 1 });
    reportProblem(name, e);
  }
}
export const jobStates = () => [...jobs].map(([name, s]) => ({ name, ...s }));

// ---------- who's online ----------
export const markSeen = (userId: string) => { seen.set(userId, now()); };
export const onlineNow = () => [...seen].filter(([, t]) => now() - t < 3 * 60_000).map(([id, at]) => ({ id, at }));

// ---------- disk ----------
export function disk(): { free: number; total: number } | null {
  try { const s = fs.statfsSync(DATA_DIR); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch { return null; }
}
const GB = 1024 ** 3;
const gb = (n: number) => `${(n / GB).toFixed(1)} GB`;

/** Everything that needs the admin's attention right now. */
export function healthIssues(): Issue[] {
  const out: Issue[] = [];
  const t = now();
  const last = listBackups()[0];
  const job = jobs.get("Backups");
  if (job?.fails) out.push({ key: "backup", level: "bad", title: "The last backup failed", detail: job.error ?? "" });
  else if (process.uptime() > 600 && (!last || t - last.created_at > 3 * 3600_000)) {
    out.push({ key: "backup", level: "bad", title: "Folio hasn't backed up recently", detail: last ? `The last one was ${dateTime(last.created_at, TIMEZONE)}.` : "There are no backups yet." });
  }
  const extra = getSetting("backup_extra_error");
  if (process.env.BACKUP_EXTRA_DIR && extra) out.push({ key: "backup-copy", level: "bad", title: "The second copy of the backup failed", detail: extra });
  const bad = getSetting("backup_check_error");
  if (bad) out.push({ key: "backup-check", level: "bad", title: "The last daily backup didn't pass its check", detail: bad });
  const d = disk();
  if (d && d.free < 5 * GB) out.push({ key: "disk", level: d.free < GB ? "bad" : "warn", title: "The disk is filling up", detail: `${gb(d.free)} left of ${gb(d.total)}. Folio needs room to save and back up.` });
  const archive = jobs.get("Evening check-in archive");
  if (archive?.fails) out.push({ key: "archive", level: "bad", title: "The evening check-in archive failed", detail: archive.error ?? "" });
  else if (isEvening(t) && !Number(getSetting(`archived_${dayKey(t, TIMEZONE)}`, "0")) && process.uptime() > 600) {
    out.push({ key: "archive", level: "bad", title: "Tonight's check-in hasn't been archived", detail: "It normally runs at 7 PM. You can archive it yourself on the Check-ins page." });
  }
  const late = JSON.parse(getSetting("archive_late", "null")) as { day: string; at: number } | null;
  if (late && t - late.at < 24 * 3600_000) out.push({ key: `archive-late-${late.day}`, level: "warn", title: `The check-in for ${late.day} was archived late`, detail: "Folio wasn't running that evening, so it was saved the next time it started and may include later changes." });
  for (const j of jobStates()) {
    if (j.fails >= 3 && !["Backups", "Evening check-in archive"].includes(j.name)) out.push({ key: `job-${j.name}`, level: "warn", title: `“${j.name}” keeps failing`, detail: j.error ?? "" });
  }
  return out;
}
function isEvening(t: number) {
  const [h, rest] = timeOfDay(t, TIMEZONE).split(":");
  return rest.endsWith("PM") && Number(h) % 12 >= 8; // from 8 PM
}

/** Tells the admins about new problems (again each day while they last), and when one clears up. */
export function sendHealthAlerts() {
  const issues = healthIssues();
  const t = now();
  const told = JSON.parse(getSetting("health_alerts", "{}")) as Record<string, { at: number; title: string }>;
  const before = JSON.stringify(told);
  const admins = all<{ id: string }>("SELECT id FROM users WHERE is_admin = 1 AND active = 1").map((u) => u.id);
  for (const i of issues) {
    if (told[i.key] && t - told[i.key].at < 24 * 3600_000) continue;
    told[i.key] = { at: t, title: i.title };
    notify(admins, null, { kind: "health", targetType: "health", title: i.title, body: i.detail });
  }
  for (const k of Object.keys(told)) {
    if (issues.some((i) => i.key === k)) continue;
    if (!k.startsWith("archive-late")) notify(admins, null, { kind: "health", targetType: "health", title: `Sorted: ${told[k].title}`, body: "Everything there is back to normal." });
    delete told[k];
  }
  if (JSON.stringify(told) !== before) setSetting("health_alerts", JSON.stringify(told));
}

export function healthReport() {
  const backups = listBackups();
  return {
    issues: healthIssues(), problems: problems(), jobs: jobStates(), online: onlineNow(), disk: disk(), backups: backups.length, lastBackup: backups[0] ?? null,
    lastDaily: backups.find((b) => b.kind === "daily") ?? null, checkedAt: Number(getSetting("backup_checked_at", "0")) || null, extraDir: process.env.BACKUP_EXTRA_DIR || "",
    startedAt: now() - Math.round(process.uptime() * 1000), dev: process.env.NODE_ENV !== "production", memory: process.memoryUsage().rss,
    people: get<{ n: number }>("SELECT count(*) AS n FROM users WHERE active = 1")?.n ?? 0,
  };
}
export type HealthReport = ReturnType<typeof healthReport>;
