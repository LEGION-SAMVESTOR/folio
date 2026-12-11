"use server";
import { revalidatePath } from "next/cache";
import { undoable } from "@/lib/undoable";
import { requireAdmin, requireMe } from "@/lib/server/session";
import { all, get, now, run, setSetting, uid } from "@/lib/db";
import { isValidDay } from "@/lib/time";
import { DEFAULT_STATUSES, type StatusDef, type TeamDef } from "@/lib/workcfg";
import { allTeams, enabledTeams, isTeam, teamCode } from "@/lib/server/workconf";
import { cleanFormat, type CheckinFormatDef } from "@/lib/checkinformat";
import { archiveCheckin, latestArchive, today } from "@/lib/server/checkins";
import { logActivity } from "@/lib/activity";
import { recordRemoved } from "@/lib/changes";
import { confirmDay } from "@/lib/server/review";
import { spawnDailyTasks } from "@/lib/server/daily";

const refresh = () => revalidatePath("/", "layout");
const clean = (s: unknown, max = 500) => String(s ?? "").trim().slice(0, max);
const pct = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace("%", ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

async function archiveNow__impl(team: string, day: string, remarks?: string) {
  const me = await requireMe();
  if (!isTeam(team)) throw new Error("Unknown team");
  if (!isValidDay(day) || day > today()) throw new Error("Pick a valid day (not in the future)");
  const row = archiveCheckin(team, day, { source: "manual", userId: me.id, remarks: remarks === undefined ? undefined : clean(remarks, 5000) });
  logActivity(me.id, "checkin.archived", { summary: `${teamCode(team)} check-in ${day}`, meta: { team: teamCode(team), day, version: row.version } });
  refresh();
  return row.version;
}

async function saveRemarks__impl(team: string, day: string, remarks: string) {
  const me = await requireMe();
  if (!isTeam(team) || !isValidDay(day)) throw new Error("Unknown team or day");
  const prev = latestArchive(team, day);
  archiveCheckin(team, day, { source: "manual", userId: me.id, text: prev?.text, remarks: clean(remarks, 5000) });
  refresh();
}

// ---------------- conversions ----------------

async function addConversion__impl(input: { day: string; clientId: string | null; product: string; platform: string; oldPct?: unknown; newPct?: unknown }) {
  const me = await requireMe();
  if (!isValidDay(input.day)) throw new Error("Pick a day");
  const product = clean(input.product, 200);
  const platform = clean(input.platform, 60) || "Shopify";
  if (!product) throw new Error("Product is required");
  if (input.clientId && !get("SELECT 1 FROM clients WHERE id = ?", input.clientId)) throw new Error("Client not found");
  const id = uid();
  run(
    "INSERT INTO conversions (id, client_id, product, platform, old_pct, new_pct, day, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    id, input.clientId || null, product, platform, pct(input.oldPct), pct(input.newPct), input.day, me.id, now(),
  );
  logActivity(me.id, "conversion.logged", { clientId: input.clientId || undefined, summary: `${product} · ${platform}`, meta: { new: pct(input.newPct), old: pct(input.oldPct), day: input.day } });
  refresh();
  return id;
}

async function updateConversion__impl(id: string, patch: { oldPct?: unknown; newPct?: unknown; platform?: string; product?: string }) {
  const me = await requireMe();
  const r = get<{ created_by: string | null }>("SELECT created_by FROM conversions WHERE id = ?", id);
  if (!r) throw new Error("Not found");
  if (r.created_by !== me.id && !me.is_admin) throw new Error("Only the person who logged it can change it");
  const cur = get<any>("SELECT * FROM conversions WHERE id = ?", id);
  run("UPDATE conversions SET old_pct = ?, new_pct = ?, platform = ?, product = ? WHERE id = ?",
    patch.oldPct !== undefined ? pct(patch.oldPct) : cur.old_pct, patch.newPct !== undefined ? pct(patch.newPct) : cur.new_pct,
    patch.platform !== undefined ? clean(patch.platform, 60) || cur.platform : cur.platform, patch.product !== undefined ? clean(patch.product, 200) || cur.product : cur.product, id);
  refresh();
}

async function deleteConversion__impl(id: string) {
  const me = await requireMe();
  const r = get<{ created_by: string | null }>("SELECT created_by FROM conversions WHERE id = ?", id);
  if (!r) return;
  if (r.created_by !== me.id && !me.is_admin) throw new Error("Only the person who logged it can remove it");
  const row = get<any>("SELECT * FROM conversions WHERE id = ?", id);
  recordRemoved(me.id, `conversions:${id}`, `Conversion “${row.product}”`, [{ table: "conversions", row }]);
  run("DELETE FROM conversions WHERE id = ?", id);
  refresh();
}

async function conversionSeries__impl(product: string, clientId: string | null) {
  await requireMe();
  return all<{ day: string; platform: string; old_pct: number | null; new_pct: number | null }>(
    "SELECT day, platform, old_pct, new_pct FROM conversions WHERE product = ? AND coalesce(client_id,'') = ? ORDER BY day", product, clientId ?? "");
}

// ---------------- recurring daily tasks ----------------

async function saveTemplate__impl(input: { id?: string; team: string | null; clientId: string; title: string; kind?: string; assignees?: string[]; weekdays?: string; active?: boolean }) {
  const me = await requireMe();
  const title = clean(input.title, 300);
  if (!title) throw new Error("Title is required");
  if (!get("SELECT 1 FROM clients WHERE id = ? AND kind != 'personal'", input.clientId)) throw new Error("Pick a client or workspace");
  const team = isTeam(input.team) ? input.team : null;
  const weekdays = [...new Set(String(input.weekdays ?? "123456").replace(/[^1-7]/g, ""))].sort().join("") || "123456";
  const assignees = JSON.stringify((input.assignees ?? []).filter((u) => get("SELECT 1 FROM users WHERE id = ?", u)));
  const kind = input.kind === "conversion" ? "conversion" : "task";
  if (input.id) {
    const cur = get<{ created_by: string | null }>("SELECT created_by FROM daily_templates WHERE id = ?", input.id);
    if (!cur) throw new Error("Not found");
    if (cur.created_by !== me.id && !me.is_admin) throw new Error("Only its creator or an admin can change this");
    run("UPDATE daily_templates SET team = ?, client_id = ?, title = ?, kind = ?, assignees = ?, weekdays = ?, active = ? WHERE id = ?",
      team, input.clientId, title, kind, assignees, weekdays, input.active === false ? 0 : 1, input.id);
    refresh();
    return input.id;
  }
  const id = uid();
  run("INSERT INTO daily_templates (id, team, client_id, title, kind, assignees, weekdays, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    id, team, input.clientId, title, kind, assignees, weekdays, 1, me.id, now());
  refresh();
  return id;
}

async function deleteTemplate__impl(id: string) {
  const me = await requireMe();
  const cur = get<{ created_by: string | null }>("SELECT created_by FROM daily_templates WHERE id = ?", id);
  if (!cur) return;
  if (cur.created_by !== me.id && !me.is_admin) throw new Error("Only its creator or an admin can remove this");
  const row = get<any>("SELECT * FROM daily_templates WHERE id = ?", id);
  recordRemoved(me.id, `daily_templates:${id}`, `Daily task “${row.title}”`, [{ table: "daily_templates", row }]);
  run("DELETE FROM daily_templates WHERE id = ?", id);
  refresh();
}

async function runTemplatesNow__impl() {
  await requireMe();
  const n = spawnDailyTasks(today());
  refresh();
  return n;
}

// ---------------- admin: statuses, codes, time tracking ----------------

async function saveStatuses__impl(list: Partial<StatusDef>[]) {
  await requireAdmin();
  const known = new Set(DEFAULT_STATUSES.map((s) => s.id));
  const cleanList = list.filter((s) => s.id && known.has(s.id)).map((s) => ({
    id: s.id!, label: clean(s.label, 40) || s.id!, color: /^#[0-9a-f]{6}$/i.test(String(s.color)) ? s.color : undefined,
    kind: s.kind === "done" || s.kind === "cancelled" ? s.kind : "open",
    setsDoneDate: !!s.setsDoneDate, inDaily: !!s.inDaily, hidden: !!s.hidden,
    clearsDeadline: !!s.clearsDeadline, asksDeadline: !!s.asksDeadline,
    teams: (s.teams ?? []).filter((t) => t === "*" || isTeam(t)),
  }));
  setSetting("statuses", JSON.stringify(cleanList));
  refresh();
}

/** Adds, renames, reorders or removes teams. A team that has tasks, people or check-ins can only be switched off. */
async function saveTeams__impl(list: (Omit<TeamDef, "id"> & { id?: string })[]) {
  await requireAdmin();
  const before = allTeams();
  const out: TeamDef[] = [];
  for (const t of list.slice(0, 20)) {
    const code = clean(t.code, 8).toUpperCase().replace(/[^A-Z0-9&-]/g, "");
    const name = clean(t.name, 60) || code;
    if (!code) throw new Error("Give every team a short code, like SD");
    if (out.some((x) => x.code === code)) throw new Error(`Two teams can't both be ${code}`);
    let id = before.some((b) => b.id === t.id) ? t.id! : code;
    // a code that was once another team's id: file the new team under its own name
    for (let n = 2; !before.some((b) => b.id === t.id) && (id === "*" || before.some((b) => b.id === id) || out.some((x) => x.id === id) || teamUse(id)); n++) id = `${code}-${n}`;
    out.push({ id, code, name });
  }
  if (!out.length) throw new Error("Keep at least one team");
  for (const b of before) if (!out.some((t) => t.id === b.id) && teamUse(b.id)) throw new Error(`${b.code} still has ${teamUse(b.id)}, so it can't be removed. Switch it off instead.`);
  const on = enabledTeams().filter((id) => out.some((t) => t.id === id));
  const added = out.filter((t) => !before.some((b) => b.id === t.id)).map((t) => t.id);
  setSetting("teams", JSON.stringify(out));
  setSetting("teams_enabled", JSON.stringify([...on, ...added].length ? [...on, ...added] : [out[0].id]));
  refresh();
}
function teamUse(id: string): string | null {
  for (const [sql, what] of [["SELECT 1 FROM tasks WHERE team = ?", "tasks"], ["SELECT 1 FROM users WHERE team = ?", "people"], ["SELECT 1 FROM checkin_archives WHERE team = ?", "archived check-ins"], ["SELECT 1 FROM daily_templates WHERE team = ?", "daily tasks"]]) if (get(`${sql} LIMIT 1`, id)) return what;
  return null;
}

/** How check-ins are worded and grouped. Null puts the built-in format back. */
async function saveCheckinFormat__impl(f: CheckinFormatDef | null, inDaily?: Record<string, boolean>) {
  await requireAdmin();
  setSetting("checkin_format", f ? JSON.stringify(cleanFormat(f)) : "null");
  if (inDaily) {
    // which statuses appear is part of each status, so Work setup → Statuses shows the same ticks
    const { loadStatuses } = await import("@/lib/server/workconf");
    await saveStatuses__impl(loadStatuses().map((s) => ({ ...s, inDaily: inDaily[s.id] ?? s.inDaily })));
  }
  refresh();
}

async function resetStatuses__impl() {
  await requireAdmin();
  setSetting("statuses", "[]");
  refresh();
}

async function setCodeOrder__impl(codes: string[]) {
  await requireAdmin();
  setSetting("client_code_order", JSON.stringify(codes.map((c) => clean(c, 8).toUpperCase()).filter(Boolean).slice(0, 30)));
  refresh();
}

async function setWorkOptions__impl(o: { timeTracking?: boolean; bullet?: string; teams?: string[]; conversions?: boolean; reviewTime?: string; reviewDays?: number[] }) {
  await requireAdmin();
  if (o.teams !== undefined) {
    const teams = o.teams.filter(isTeam);
    if (!teams.length) throw new Error("Keep at least one team switched on");
    setSetting("teams_enabled", JSON.stringify(teams));
  }
  if (o.reviewTime !== undefined) {
    if (o.reviewTime !== "off" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.reviewTime)) throw new Error("Pick a valid time");
    setSetting("review_time", o.reviewTime);
  }
  if (o.reviewDays !== undefined) setSetting("review_days", JSON.stringify(o.reviewDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)));
  if (o.conversions !== undefined) setSetting("conversions", o.conversions ? "1" : "0");
  if (o.timeTracking !== undefined) setSetting("time_tracking", o.timeTracking ? "1" : "0");
  if (o.bullet !== undefined) setSetting("checkin_bullet", o.bullet === "" ? "" : o.bullet === "-" ? "- " : "• ");
  refresh();
}

/** "My tasks are right for today's check-in." */
async function confirmReview__impl() {
  const me = await requireMe();
  confirmDay(me.id, today());
  refresh();
  return true;
}

export const confirmReview = undoable(confirmReview__impl);
export const archiveNow = undoable(archiveNow__impl);
export const saveRemarks = undoable(saveRemarks__impl);
export const addConversion = undoable(addConversion__impl);
export const updateConversion = undoable(updateConversion__impl);
export const deleteConversion = undoable(deleteConversion__impl);
export const conversionSeries = undoable(conversionSeries__impl);
export const saveTemplate = undoable(saveTemplate__impl);
export const deleteTemplate = undoable(deleteTemplate__impl);
export const runTemplatesNow = undoable(runTemplatesNow__impl);
export const saveTeams = undoable(saveTeams__impl);
export const saveCheckinFormat = undoable(saveCheckinFormat__impl);
export const saveStatuses = undoable(saveStatuses__impl);
export const resetStatuses = undoable(resetStatuses__impl);
export const setCodeOrder = undoable(setCodeOrder__impl);
export const setWorkOptions = undoable(setWorkOptions__impl);
