import { all, getSetting } from "../db";
import { DEFAULT_CODE_ORDER, DEFAULT_TEAMS, mergeStatuses, withNewTeams, type ClientLite, type StatusDef, type Team, type TeamDef } from "../workcfg";
import { cleanFormat, type CheckinFormatDef } from "../checkinformat";

/** Every team, switched on or not. */
export function allTeams(): TeamDef[] {
  try {
    const v = JSON.parse(getSetting("teams", "null"));
    if (Array.isArray(v) && v.length) return v.filter((t) => t && typeof t.id === "string" && t.id).map((t) => ({ id: t.id, code: String(t.code || t.id), name: String(t.name || t.code || t.id) }));
  } catch { /* default */ }
  return DEFAULT_TEAMS;
}
export const isTeam = (t: unknown): t is Team => allTeams().some((x) => x.id === t);
export const teamCode = (id: string) => allTeams().find((t) => t.id === id)?.code ?? id;
/** How check-ins are written (Admin → Check-in format). */
export function checkinFormat(): CheckinFormatDef {
  try { return cleanFormat(JSON.parse(getSetting("checkin_format", "null"))); } catch { return cleanFormat(null); }
}

export function loadStatuses(): StatusDef[] {
  try { return withNewTeams(mergeStatuses(JSON.parse(getSetting("statuses", "[]"))), allTeams()); } catch { return withNewTeams(mergeStatuses(null), allTeams()); }
}
export function codeOrder(): string[] {
  try { const v = JSON.parse(getSetting("client_code_order", "null")); return Array.isArray(v) && v.length ? v : DEFAULT_CODE_ORDER; } catch { return DEFAULT_CODE_ORDER; }
}
export const timeTrackingOn = () => getSetting("time_tracking", "0") === "1";
export const checkinBullet = () => getSetting("checkin_bullet", "• ");
export function allClientsLite(): ClientLite[] {
  return all<ClientLite>("SELECT id, name, code, kind, sort_order, color FROM clients");
}

/** Teams switched on in Admin → Work setup. Only SD to start with; the others can be turned back on later. */
export function enabledTeams(): Team[] {
  try {
    const v = JSON.parse(getSetting("teams_enabled", '["SD"]'));
    const list = Array.isArray(v) ? v : [];
    const on = allTeams().map((t) => t.id).filter((id) => list.includes(id));
    return on.length ? on : [allTeams()[0].id];
  } catch { return [allTeams()[0].id]; }
}
/** The SD conversion log (and its block in the check-in). Off unless switched on. */
export const conversionsOn = () => getSetting("conversions", "0") === "1";
