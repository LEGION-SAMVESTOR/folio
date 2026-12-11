import { DEFAULT_FORMAT, fill, type CheckinFormatDef } from "./checkinformat";

// Work-status rules shared by server and client: teams, statuses (with their flags),
// client ordering and the check-in text formats that replace the "Work Status" sheet.

/** id never changes once made (tasks and archives are filed under it); code and name are what people see. */
export type TeamDef = { id: string; code: string; name: string };
export type Team = string;
/** The teams Folio starts with. The live list (Admin → Work setup) comes from allTeams() / useSession().allTeams. */
export const DEFAULT_TEAMS: TeamDef[] = [
  { id: "SD", code: "SD", name: "Store Development" },
  { id: "CRO", code: "CRO", name: "Conversion" },
  { id: "GD", code: "GD", name: "Graphic Design" },
];

/** kind decides list order and counting: open first, then done, then cancelled. */
export type StatusKind = "open" | "done" | "cancelled";
export type StatusDef = {
  id: string;
  label: string;
  color: string;
  kind: StatusKind;
  /** Setting this status stamps today's date as the done date; any other status clears it. */
  setsDoneDate: boolean;
  /** Listed in the daily check-in (done-date statuses only on the day they were set). */
  inDaily: boolean;
  /** Hidden from default task lists (still searchable, still in history). */
  hidden: boolean;
  /** Teams that offer this status. "*" = tasks with no team (general / personal). */
  teams: Team[];
  /** Setting this status removes the task's deadline (e.g. waiting on the client). */
  clearsDeadline?: boolean;
  /** Moving a task with no deadline into this status asks for one. */
  asksDeadline?: boolean;
};

const ALL: Team[] = ["SD", "CRO", "GD", "*"];
export const DEFAULT_STATUSES: StatusDef[] = [
  // inDaily follows the sheet's daily formula: only In Progress, plus Done / Preview Sent / Message Sent on their day
  { id: "to_be_started", label: "To be Started", color: "#8e8a83", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ALL },
  { id: "in_progress", label: "In Progress", color: "#3b82d6", kind: "open", setsDoneDate: false, inDaily: true, hidden: false, teams: ALL, asksDeadline: true },
  { id: "checking", label: "Checking", color: "#d9822b", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ALL, asksDeadline: true },
  { id: "under_updation", label: "Under Updation", color: "#8b5cf6", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ["CRO", "GD"], asksDeadline: true },
  { id: "pending", label: "Pending", color: "#c9a227", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ["SD", "CRO", "GD"] },
  { id: "hold", label: "Hold", color: "#a0663c", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ALL },
  { id: "confirmation", label: "Confirmation Sent/Pending", color: "#d946a8", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ALL, clearsDeadline: true },
  { id: "paused", label: "Paused", color: "#7d8a96", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ["SD", "CRO", "GD"] },
  { id: "preview_sent", label: "Preview Sent", color: "#14a3a3", kind: "open", setsDoneDate: true, inDaily: true, hidden: false, teams: ["SD"] },
  { id: "message_sent", label: "Message Sent", color: "#2c9c6a", kind: "open", setsDoneDate: true, inDaily: true, hidden: false, teams: ["SD"] },
  { id: "internal", label: "Internal", color: "#6b7280", kind: "open", setsDoneDate: false, inDaily: false, hidden: false, teams: ["SD"] },
  { id: "done", label: "Done", color: "#1f9d55", kind: "done", setsDoneDate: true, inDaily: true, hidden: false, teams: ALL },
  { id: "cancelled", label: "Cancelled", color: "#b04a4a", kind: "cancelled", setsDoneDate: false, inDaily: false, hidden: true, teams: ["SD", "CRO", "*"] },
];

export function mergeStatuses(overrides: Partial<StatusDef>[] | null | undefined): StatusDef[] {
  if (!overrides?.length) return DEFAULT_STATUSES;
  const byId = new Map(DEFAULT_STATUSES.map((s) => [s.id, { ...s }]));
  const order: string[] = [];
  for (const o of overrides) {
    if (!o.id) continue;
    const base = byId.get(o.id);
    byId.set(o.id, { ...(base ?? { id: o.id, label: o.id, color: "#8e8a83", kind: "open", setsDoneDate: false, inDaily: true, hidden: false, teams: ALL }), ...o } as StatusDef);
    order.push(o.id);
  }
  const rest = DEFAULT_STATUSES.map((s) => s.id).filter((id) => !order.includes(id));
  return [...order, ...rest].map((id) => byId.get(id)!).filter(Boolean);
}

/** The statuses a team can use. A team that has none of its own (new, or since removed) gets the ones for "no team". */
export const statusesFor = (all: StatusDef[], team: string | null | undefined) => {
  const own = team ? all.filter((s) => s.teams.includes(team)) : [];
  return own.length ? own : all.filter((s) => s.teams.includes("*"));
};
/** A new team starts with every status the general tasks have, plus the ones the first team uses, until the admin picks. */
export function withNewTeams(list: StatusDef[], teams: TeamDef[]): StatusDef[] {
  const fresh = teams.filter((t) => !list.some((s) => s.teams.includes(t.id)));
  if (!fresh.length) return list;
  const like = teams.find((t) => !fresh.includes(t))?.id;
  return list.map((s) => (s.teams.includes("*") || (like && s.teams.includes(like)) ? { ...s, teams: [...s.teams, ...fresh.map((t) => t.id)] } : s));
}
// ids used before the team statuses existed (still found in old activity rows)
const LEGACY: Record<string, string> = { todo: "to_be_started", review: "checking" };
export const statusDef = (all: StatusDef[], id: string): StatusDef =>
  all.find((s) => s.id === id) ?? all.find((s) => s.id === LEGACY[id]) ?? { id, label: id, color: "#8e8a83", kind: "open", setsDoneDate: false, inDaily: true, hidden: false, teams: ALL };
export const KIND_RANK: Record<StatusKind, number> = { open: 0, done: 1, cancelled: 2 };

/** Done-date rule that replaces the sheet's onEdit script. */
export function doneDateFor(all: StatusDef[], status: string, today: string, previous: { status: string; done_date: string | null }): string | null {
  const def = statusDef(all, status);
  if (!def.setsDoneDate) return null;
  // keep the original date if the status didn't really change
  if (previous.status === status && previous.done_date) return previous.done_date;
  return today;
}

// ---------- client ordering ----------
export const DEFAULT_CODE_ORDER = ["ZW", "KN", "RW", "AUJ", "BM"];
export type ClientLite = { id: string; name: string; code: string | null; kind: string; sort_order: number; color?: string };

/** ZW, KN, RW, AUJ, BM, then other clients by name, then internal workspaces (Additional last). */
export function clientRank(c: ClientLite, codeOrder = DEFAULT_CODE_ORDER): [number, number, string] {
  if (c.kind === "personal") return [4, 0, c.name];
  if (c.kind === "internal") return [3, c.sort_order, c.name];
  const i = c.code ? codeOrder.indexOf(c.code.toUpperCase()) : -1;
  if (i >= 0) return [0, i, ""];
  return [1, c.sort_order, c.name.toLowerCase()];
}
export function compareClients(a: ClientLite, b: ClientLite, codeOrder = DEFAULT_CODE_ORDER) {
  const x = clientRank(a, codeOrder), y = clientRank(b, codeOrder);
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
}
export const clientLabel = (c: Pick<ClientLite, "code" | "name">) => c.code || c.name;

// ---------- check-in text ----------
export type CheckinTask = {
  title: string; status: string; pending: string; images: number | null; kind: string;
  client: ClientLite; assignees: string[]; done_date: string | null; start_date: string | null;
  /** creation order, so lists follow the sheet's row order */
  seq?: number;
};
export type ConversionRow = { client: ClientLite; product: string; platform: string; old_pct: number | null; new_pct: number | null };

/** "10/12/2026" from "2026-12-10" */
export const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const pct = (n: number | null) => (n == null ? "–" : `${+n.toFixed(2)}%`);

/** Never in a daily check-in, whatever the admin's status flags say. */
const NEVER_IN_CHECKIN = new Set(["paused", "cancelled"]);

/** The "Active" filter on task lists. */
export const ACTIVE_FILTER = ["confirmation", "in_progress", "to_be_started", "preview_sent", "message_sent", "paused"];
/** Statuses that park a task: making a task with the same name for the same client opens this one instead. */
export const PARKED_STATUSES = ["hold", "paused", "cancelled"];

/** Task lists show a task only while it isn't done or cancelled, or if it was done today. */
export function shownByDefault(t: { status: string; done_date: string | null; completed_at: number | null }, statuses: StatusDef[], today: string, todayStart: number): boolean {
  const kind = statusDef(statuses, t.status).kind;
  if (kind === "cancelled") return false;
  if (kind === "done") return t.done_date === today || (t.completed_at ?? 0) >= todayStart;
  return true;
}

/**
 * Daily rule, same as the sheet formula: In Progress tasks always; Done / Preview Sent / Message Sent
 * only on the day they were set. Other statuses (Hold, Checking, To be Started…) stay out.
 */
function inDaily(t: CheckinTask, st: StatusDef[], day: string) {
  const d = statusDef(st, t.status);
  if (t.kind === "conversion") return false;
  if (NEVER_IN_CHECKIN.has(t.status) || d.kind === "cancelled") return false;
  if (!d.inDaily) return false;
  if (d.setsDoneDate) return t.done_date === day; // done / sent items show on their day only
  if (t.done_date && t.done_date < day) return false;
  return !t.start_date || t.start_date <= day;
}
/** Sheet row order: oldest task first. */
const byOrder = (order?: string[]) => (a: CheckinTask, b: CheckinTask) =>
  compareClients(a.client, b.client, order) || (a.seq ?? 0) - (b.seq ?? 0) || a.title.localeCompare(b.title);

/** What each {placeholder} in a check-in line stands for. {update}: Done / Preview Sent → the status; Message Sent → "Message Sent to …"; otherwise the Pending note, or the status. */
function lineValues(t: CheckinTask, st: StatusDef[], fmt: CheckinFormatDef, names?: Map<string, string>): Record<string, string> {
  const d = statusDef(st, t.status);
  const label = fmt.say[t.status] ?? d.label;
  const note = t.pending.trim();
  let update: string;
  if (t.status === "message_sent") update = label + (note ? (/^to /i.test(note) ? ` ${note}` : ` to ${note}`) : "");
  else if (d.setsDoneDate || d.kind === "done") update = label;
  else update = note || label;
  return {
    task: t.title.trim(), update, status: label, note, client: clientLabel(t.client), clientname: t.client.name,
    people: t.assignees.map((a) => names?.get(a) ?? "").filter(Boolean).join(", "), done: t.done_date ? dmy(t.done_date) : "", start: t.start_date ? dmy(t.start_date) : "",
  };
}
export function dailyLine(t: CheckinTask, st: StatusDef[], bullet = "• ", fmt = DEFAULT_FORMAT, names?: Map<string, string>) {
  return bullet + fill(fmt.daily.line, lineValues(t, st, fmt, names));
}

/**
 * Client blocks in office order (ZW, KN, RW, AUJ, BM, other clients A–Z, then "Additional tasks").
 * Like the sheet, a client that has any task for the team gets its heading even when nothing is listed under it.
 */
function clientBlocks(rows: CheckinTask[], line: (t: CheckinTask) => string, o: { clients: ClientLite[]; present?: Set<string>; showEmptyClients?: boolean; codeOrder: string[]; extra?: string }): string[] {
  const out: string[] = [];
  const clients = o.clients.filter((c) => c.kind === "client").sort((a, b) => compareClients(a, b, o.codeOrder));
  for (const c of clients) {
    const mine = rows.filter((t) => t.client.id === c.id);
    const showEmpty = o.showEmptyClients ?? (o.present ? o.present.has(c.id) : o.codeOrder.includes((c.code ?? "").toUpperCase()));
    if (!mine.length && !showEmpty) continue;
    out.push([clientLabel(c), ...mine.map(line)].join("\n"));
  }
  const extra = rows.filter((t) => t.client.kind !== "client");
  const hasAdd = o.present ? o.clients.some((c) => c.kind === "internal" && o.present!.has(c.id)) : false;
  if (extra.length || (hasAdd && o.showEmptyClients !== false)) out.push([o.extra ?? DEFAULT_FORMAT.daily.extra, ...extra.map(line)].join("\n"));
  return out;
}

/** Daily check-in, grouped by client in the office order. */
export function dailyCheckin(opts: {
  day: string; tasks: CheckinTask[]; statuses: StatusDef[]; clients: ClientLite[];
  conversions?: ConversionRow[]; bullet?: string; showEmptyClients?: boolean; codeOrder?: string[]; present?: Set<string>;
  format?: CheckinFormatDef; names?: Map<string, string>;
}): string {
  const { day, statuses, bullet = "• ", names } = opts;
  const fmt = opts.format ?? DEFAULT_FORMAT, how = fmt.daily;
  const order = opts.codeOrder ?? DEFAULT_CODE_ORDER;
  const rows = opts.tasks.filter((t) => inDaily(t, statuses, day)).sort(byOrder(order));
  const line = (t: CheckinTask) => dailyLine(t, statuses, bullet, fmt, names);
  const blocks = how.groupBy === "client"
    ? clientBlocks(rows, line, { clients: opts.clients, present: opts.present, showEmptyClients: how.emptyClients ? opts.showEmptyClients : false, codeOrder: order, extra: how.extra })
    : otherBlocks(rows, line, how.groupBy, statuses, fmt, names);
  const conv = opts.conversions ?? [];
  if (conv.length) {
    const lines = ["Conversion"];
    const byProduct = new Map<string, ConversionRow[]>();
    for (const r of conv) {
      const k = clientLabel(r.client) ? `${clientLabel(r.client)} - ${r.product}` : r.product;
      byProduct.set(k, [...(byProduct.get(k) ?? []), r]);
    }
    for (const [k, list] of byProduct) {
      list.forEach((r, i) => lines.push(`${i === 0 ? `${k} - ` : ""}${r.platform} -- ${pct(r.new_pct)} || ${pct(r.old_pct)}`));
    }
    // the sheet puts Additional tasks last, so conversions go just before it
    const addAt = blocks.findIndex((b) => b.split("\n")[0] === how.extra);
    blocks.splice(addAt < 0 ? blocks.length : addAt, 0, lines.join("\n"));
  }
  return [fill(how.title, { date: dmy(day) }), ...blocks].filter(Boolean).join("\n\n");
}

/** Grouped by person or status, or one plain list. */
function otherBlocks(rows: CheckinTask[], line: (t: CheckinTask) => string, by: "person" | "status" | "none", st: StatusDef[], fmt: CheckinFormatDef, names?: Map<string, string>): string[] {
  if (by === "none") return rows.length ? [rows.map(line).join("\n")] : [];
  if (by === "status") return st.flatMap((s) => {
    const mine = rows.filter((t) => t.status === s.id);
    return mine.length ? [[fmt.say[s.id] ?? s.label, ...mine.map(line)].join("\n")] : [];
  });
  return byPerson(rows, names).map(([name, list]) => [name, ...list.map(line)].join("\n"));
}
function byPerson(rows: CheckinTask[], names?: Map<string, string>): [string, CheckinTask[]][] {
  const people = new Map<string, CheckinTask[]>();
  for (const t of rows) for (const a of t.assignees.length ? t.assignees : ["—"]) people.set(a, [...(people.get(a) ?? []), t]);
  return [...people].sort((a, b) => (names?.get(a[0]) ?? a[0]).localeCompare(names?.get(b[0]) ?? b[0])).map(([id, list]) => [names?.get(id) ?? "Unassigned", list]);
}

/** Done for the weekly list: a done-kind status, or any status whose name says done / live (as the sheet's REGEXMATCH). */
const isCompleted = (d: StatusDef) => d.kind === "done" || /done|live/i.test(d.label);

/**
 * Weekly check-in, same as the sheet formula: tasks STARTED in the last 7 days (day-7 … day), split into
 * "Task Completed/Done" ("Title - Status") and "Task Pending/Paused" ("Title - Pending [done date]"), by client.
 * Cancelled tasks are left out.
 */
export function weeklyCheckin(opts: { day: string; tasks: CheckinTask[]; statuses: StatusDef[]; since?: string; codeOrder?: string[]; clients?: ClientLite[]; present?: Set<string>; format?: CheckinFormatDef; names?: Map<string, string> }): string {
  const { day, statuses } = opts;
  const fmt = opts.format ?? DEFAULT_FORMAT, how = fmt.weekly;
  const since = opts.since ?? addDaysKey(day, -how.days);
  const order = opts.codeOrder ?? DEFAULT_CODE_ORDER;
  const clients = opts.clients ?? [...new Map(opts.tasks.map((t) => [t.client.id, t.client])).values()];
  const rows = opts.tasks
    .filter((t) => t.kind !== "conversion" && !!t.start_date && t.start_date >= since && t.start_date <= day)
    .filter((t) => statusDef(statuses, t.status).kind !== "cancelled")
    .sort(byOrder(order));
  const done = rows.filter((t) => isCompleted(statusDef(statuses, t.status)));
  const pending = rows.filter((t) => !isCompleted(statusDef(statuses, t.status)));
  const o = { clients, present: opts.present, codeOrder: order, extra: fmt.daily.extra, showEmptyClients: fmt.daily.emptyClients ? undefined : false };
  const line = (template: string) => (t: CheckinTask) => fill(template, lineValues(t, statuses, fmt, opts.names));
  return [
    fill(how.title, { from: dmy(since), date: dmy(day) }),
    how.doneHeading, ...clientBlocks(done, line(how.doneLine), o),
    "=".repeat(88),
    how.pendingHeading, ...clientBlocks(pending, line(how.pendingLine), o),
  ].filter(Boolean).join("\n\n");
}
/** "2026-12-10" ± n days, without the server time helpers (this file is shared with the browser). */
function addDaysKey(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Name:\n>task - CODE" per person (CRO allocation style). */
export function byPersonCheckin(opts: { tasks: CheckinTask[]; statuses: StatusDef[]; day: string; names: Map<string, string>; codeOrder?: string[]; format?: CheckinFormatDef }): string {
  const fmt = opts.format ?? DEFAULT_FORMAT, how = fmt.person;
  const rows = opts.tasks.filter((t) => inDaily(t, opts.statuses, opts.day)).sort(byOrder(opts.codeOrder));
  const blocks = byPerson(rows, opts.names).map(([name, list]) =>
    [fill(how.heading, { name }), ...list.map((t) => fill(how.line, lineValues(t, opts.statuses, fmt, opts.names)))].join("\n"));
  return [fill(how.title, { date: dmy(opts.day) }), ...blocks].filter(Boolean).join("\n\n");
}
