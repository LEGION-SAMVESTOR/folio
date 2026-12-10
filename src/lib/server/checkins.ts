import { all, get, now, run } from "../db";
import { TIMEZONE } from "../config";
import { addDays, todayKey, weekday } from "../time";
import {
  byPersonCheckin, dailyCheckin, gdCheckin, weeklyCheckin,
  type CheckinTask, type ClientLite, type ConversionRow, type Team,
} from "../workcfg";
import { allClientsLite, checkinBullet, codeOrder, conversionsOn, loadStatuses } from "./workconf";

export type CheckinFormat = "daily" | "person" | "weekly" | "gd";

/** All tasks of a team that could appear in a check-in for `day` (open ones + those closed that week). */
export function checkinTasks(team: Team, day: string): CheckinTask[] {
  const clients = new Map(allClientsLite().map((c) => [c.id, c]));
  const since = addDays(day, -7);
  const rows = all<{
    id: string; title: string; status: string; pending: string; images: number | null; kind: string; client_id: string;
    done_date: string | null; start_date: string | null; assignees: string | null; created_at: number;
  }>(
    `SELECT t.id, t.title, t.status, t.pending, t.images, t.kind, t.client_id, t.done_date, t.start_date, t.created_at,
       (SELECT group_concat(user_id) FROM task_assignees a WHERE a.task_id = t.id) AS assignees
     FROM tasks t WHERE t.deleted_at IS NULL AND t.team = ? AND t.kind != 'personal'
       AND (t.done_date IS NULL OR t.done_date >= ?) AND (t.start_date IS NULL OR t.start_date <= ?)`,
    team, since, day,
  );
  return rows.map((r) => ({
    title: r.title, status: r.status, pending: r.pending, images: r.images, kind: r.kind,
    client: clients.get(r.client_id) ?? { id: r.client_id, name: "?", code: null, kind: "client", sort_order: 100 },
    assignees: r.assignees ? r.assignees.split(",") : [], done_date: r.done_date, start_date: r.start_date, seq: r.created_at,
  }));
}

export function conversionsFor(day: string): (ConversionRow & { id: string; client_id: string | null; created_by: string | null })[] {
  const clients = new Map(allClientsLite().map((c) => [c.id, c]));
  return all<{ id: string; client_id: string | null; product: string; platform: string; old_pct: number | null; new_pct: number | null; created_by: string | null }>(
    "SELECT * FROM conversions WHERE day = ? ORDER BY client_id, product, platform", day,
  ).map((r) => ({
    ...r,
    client: (r.client_id && clients.get(r.client_id)) || ({ id: "", name: "", code: "", kind: "client", sort_order: 0 } as ClientLite),
  }));
}

export function generateCheckin(team: Team, day: string, format: CheckinFormat): string {
  const statuses = loadStatuses();
  const tasks = checkinTasks(team, day);
  const clients = allClientsLite();
  const order = codeOrder();
  // like the sheet: a client that has any task for this team gets its heading, even if nothing is listed today
  const present = new Set(all<{ client_id: string }>(
    "SELECT DISTINCT client_id FROM tasks WHERE deleted_at IS NULL AND team = ? AND kind != 'personal'", team).map((r) => r.client_id));
  if (format === "weekly") return weeklyCheckin({ day, tasks, statuses, since: addDays(day, -7), codeOrder: order, clients, present });
  if (format === "gd") return gdCheckin({ day, tasks, statuses, codeOrder: order });
  if (format === "person") {
    const names = new Map(all<{ id: string; name: string }>("SELECT id, name FROM users").map((u) => [u.id, u.name]));
    return byPersonCheckin({ day, tasks, statuses, names, codeOrder: order });
  }
  return dailyCheckin({
    day, tasks, statuses, clients, bullet: checkinBullet(), codeOrder: order, present,
    conversions: team === "SD" && conversionsOn() ? conversionsFor(day) : [],
  });
}

/** The text the archive stores for a team/day: the team's main format, plus the weekly section on Mondays. */
export function archiveText(team: Team, day: string): string {
  const main = generateCheckin(team, day, team === "GD" ? "gd" : "daily");
  const monday = weekday(day) === 1;
  return monday ? `${main}\n\n— Weekly —\n${generateCheckin(team, day, "weekly")}` : main;
}

export type ArchiveRow = { id: number; team: string; day: string; version: number; text: string; remarks: string; source: string; created_by: string | null; created_at: number };

export function latestArchive(team: string, day: string): ArchiveRow | undefined {
  return get<ArchiveRow>("SELECT * FROM checkin_archives WHERE team = ? AND day = ? ORDER BY version DESC LIMIT 1", team, day);
}

/** Store today's check-in. Re-archiving the same day adds a new version only if something changed. */
export function archiveCheckin(team: Team, day: string, o: { source: "auto" | "manual" | "import"; userId?: string | null; text?: string; remarks?: string }): ArchiveRow {
  const text = o.text ?? archiveText(team, day);
  const prev = latestArchive(team, day);
  const remarks = o.remarks ?? prev?.remarks ?? "";
  if (prev && prev.text === text && prev.remarks === remarks) return prev;
  run(
    "INSERT INTO checkin_archives (team, day, version, text, remarks, source, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)",
    team, day, (prev?.version ?? 0) + 1, text, remarks, o.source, o.userId ?? null, now(),
  );
  return latestArchive(team, day)!;
}

export function archiveDays(team: string, limit = 400): { day: string; versions: number; preview: string; remarks: string }[] {
  return all(
    `SELECT a.day, count(*) AS versions,
       (SELECT text FROM checkin_archives b WHERE b.team = a.team AND b.day = a.day ORDER BY version DESC LIMIT 1) AS preview,
       (SELECT remarks FROM checkin_archives b WHERE b.team = a.team AND b.day = a.day ORDER BY version DESC LIMIT 1) AS remarks
     FROM checkin_archives a WHERE a.team = ? GROUP BY a.day ORDER BY a.day DESC LIMIT ?`,
    team, limit,
  );
}

export const today = () => todayKey(TIMEZONE);
