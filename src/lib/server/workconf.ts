import { all, getSetting } from "../db";
import { DEFAULT_CODE_ORDER, TEAMS, isTeam, mergeStatuses, type ClientLite, type StatusDef, type Team } from "../workcfg";

export function loadStatuses(): StatusDef[] {
  try { return mergeStatuses(JSON.parse(getSetting("statuses", "[]"))); } catch { return mergeStatuses(null); }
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
    const list = (Array.isArray(v) ? v : []).filter(isTeam) as Team[];
    return list.length ? TEAMS.map((t) => t.id).filter((id) => list.includes(id)) : ["SD"];
  } catch { return ["SD"]; }
}
/** The SD conversion log (and its block in the check-in). Off unless switched on. */
export const conversionsOn = () => getSetting("conversions", "0") === "1";
