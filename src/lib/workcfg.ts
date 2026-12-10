// Work-status rules shared by server and client: teams, statuses (with their flags),
// client ordering and the check-in text formats that replace the "Work Status" sheet.

export const TEAMS = [
  { id: "SD", label: "SD", name: "Store Development" },
  { id: "CRO", label: "CRO", name: "Conversion" },
  { id: "GD", label: "GD", name: "Graphic Design" },
] as const;
export type Team = (typeof TEAMS)[number]["id"];
export const isTeam = (t: unknown): t is Team => TEAMS.some((x) => x.id === t);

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
  teams: (Team | "*")[];
  /** Setting this status removes the task's deadline (e.g. waiting on the client). */
  clearsDeadline?: boolean;
  /** Moving a task with no deadline into this status asks for one. */
  asksDeadline?: boolean;
};

const ALL: (Team | "*")[] = ["SD", "CRO", "GD", "*"];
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

export const statusesFor = (all: StatusDef[], team: string | null | undefined) =>
  all.filter((s) => s.teams.includes((isTeam(team) ? team : "*") as Team | "*"));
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

/** "• Title - X": Done / Preview Sent → the status; Message Sent → "Message Sent to …"; otherwise the Pending note, or the status. */
export function dailyLine(t: CheckinTask, st: StatusDef[], bullet = "• ") {
  const d = statusDef(st, t.status);
  const note = t.pending.trim();
  let what: string;
  if (t.status === "message_sent") what = d.label + (note ? (/^to /i.test(note) ? ` ${note}` : ` to ${note}`) : "");
  else if (d.setsDoneDate || d.kind === "done") what = d.label;
  else what = note || d.label;
  return `${bullet}${t.title.trim()} - ${what}`;
}

/**
 * Client blocks in office order (ZW, KN, RW, AUJ, BM, other clients A–Z, then "Additional tasks").
 * Like the sheet, a client that has any task for the team gets its heading even when nothing is listed under it.
 */
function clientBlocks(rows: CheckinTask[], line: (t: CheckinTask) => string, o: { clients: ClientLite[]; present?: Set<string>; showEmptyClients?: boolean; codeOrder: string[] }): string[] {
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
  if (extra.length || (hasAdd && o.showEmptyClients !== false)) out.push(["Additional tasks", ...extra.map(line)].join("\n"));
  return out;
}

/** Daily check-in, grouped by client in the office order. */
export function dailyCheckin(opts: {
  day: string; tasks: CheckinTask[]; statuses: StatusDef[]; clients: ClientLite[];
  conversions?: ConversionRow[]; bullet?: string; showEmptyClients?: boolean; codeOrder?: string[]; present?: Set<string>;
}): string {
  const { day, statuses, bullet = "• " } = opts;
  const order = opts.codeOrder ?? DEFAULT_CODE_ORDER;
  const rows = opts.tasks.filter((t) => inDaily(t, statuses, day)).sort(byOrder(order));
  const blocks = clientBlocks(rows, (t) => dailyLine(t, statuses, bullet), { clients: opts.clients, present: opts.present, showEmptyClients: opts.showEmptyClients, codeOrder: order });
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
    const addAt = blocks.findIndex((b) => b.startsWith("Additional tasks"));
    blocks.splice(addAt < 0 ? blocks.length : addAt, 0, lines.join("\n"));
  }
  return [`Checkins [${dmy(day)}]`, ...blocks].join("\n\n");
}

/** Done for the weekly list: a done-kind status, or any status whose name says done / live (as the sheet's REGEXMATCH). */
const isCompleted = (d: StatusDef) => d.kind === "done" || /done|live/i.test(d.label);

/**
 * Weekly check-in, same as the sheet formula: tasks STARTED in the last 7 days (day-7 … day), split into
 * "Task Completed/Done" ("Title - Status") and "Task Pending/Paused" ("Title - Pending [done date]"), by client.
 * Cancelled tasks are left out.
 */
export function weeklyCheckin(opts: { day: string; tasks: CheckinTask[]; statuses: StatusDef[]; since?: string; codeOrder?: string[]; clients?: ClientLite[]; present?: Set<string> }): string {
  const { day, statuses } = opts;
  const since = opts.since ?? addDaysKey(day, -7);
  const order = opts.codeOrder ?? DEFAULT_CODE_ORDER;
  const clients = opts.clients ?? [...new Map(opts.tasks.map((t) => [t.client.id, t.client])).values()];
  const rows = opts.tasks
    .filter((t) => t.kind !== "conversion" && !!t.start_date && t.start_date >= since && t.start_date <= day)
    .filter((t) => statusDef(statuses, t.status).kind !== "cancelled")
    .sort(byOrder(order));
  const done = rows.filter((t) => isCompleted(statusDef(statuses, t.status)));
  const pending = rows.filter((t) => !isCompleted(statusDef(statuses, t.status)));
  const o = { clients, present: opts.present, codeOrder: order };
  const completedBlocks = clientBlocks(done, (t) => `${t.title.trim()} - ${statusDef(statuses, t.status).label}`, o);
  const pendingBlocks = clientBlocks(pending, (t) =>
    `${t.title.trim()}${t.pending.trim() ? ` - ${t.pending.trim()}` : ""}${t.done_date ? ` [${dmy(t.done_date)}]` : ""}`, o);
  return [
    `Weekly Checkins [${dmy(since)} - ${dmy(day)}]`,
    "Task Completed/Done", ...completedBlocks,
    "=".repeat(88),
    "Task Pending/Paused", ...pendingBlocks,
  ].join("\n\n");
}
/** "2026-12-10" ± n days, without the server time helpers (this file is shared with the browser). */
function addDaysKey(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "Name:\n>task - CODE" per person (CRO / GD allocation style). */
export function byPersonCheckin(opts: { tasks: CheckinTask[]; statuses: StatusDef[]; day: string; names: Map<string, string>; codeOrder?: string[] }): string {
  const rows = opts.tasks.filter((t) => inDaily(t, opts.statuses, opts.day)).sort(byOrder(opts.codeOrder));
  const people = new Map<string, CheckinTask[]>();
  for (const t of rows) for (const a of t.assignees.length ? t.assignees : ["—"]) people.set(a, [...(people.get(a) ?? []), t]);
  const out: string[] = [];
  for (const [id, list] of [...people].sort((a, b) => (opts.names.get(a[0]) ?? a[0]).localeCompare(opts.names.get(b[0]) ?? b[0]))) {
    if (out.length) out.push("");
    out.push(`${opts.names.get(id) ?? "Unassigned"}:`, ...list.map((t) => `>${t.title.trim()} - ${clientLabel(t.client)}`));
  }
  return out.join("\n");
}

/** GD: "♦ Client : N images (task) — status" */
export function gdCheckin(opts: { day: string; tasks: CheckinTask[]; statuses: StatusDef[]; codeOrder?: string[] }): string {
  const rows = opts.tasks.filter((t) => inDaily(t, opts.statuses, opts.day)).sort(byOrder(opts.codeOrder));
  const out = [`GD check-in ${dmy(opts.day)}`];
  for (const t of rows) {
    const imgs = t.images != null ? `${t.images} image${t.images === 1 ? "" : "s"} ` : "";
    const extra = t.pending.trim() && !/^\d+$/.test(t.pending.trim()) ? ` · ${t.pending.trim()}` : "";
    out.push(`♦ ${t.client.name} : ${imgs}(${t.title.trim()}) — ${statusDef(opts.statuses, t.status).label}${extra}`);
  }
  return out.join("\n");
}
