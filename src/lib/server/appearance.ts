import "server-only";
import { all, get, getSetting } from "../db";
import { cleanCss, mergePrefs, sanitizePrefs, type Prefs } from "../appearance";

const parse = (s: string | undefined | null): unknown => {
  if (!s) return {};
  try { return JSON.parse(s); } catch { return {}; }
};

/** The admin-chosen office default (what new and unset people get). */
export function officeDefault(): Prefs {
  return sanitizePrefs(parse(getSetting("appearance_default", "")));
}

/** What the person saved, without the office default layered in ({} if nothing yet). */
export function storedPrefs(userId: string): unknown {
  return parse(get<{ prefs: string }>("SELECT prefs FROM user_prefs WHERE user_id = ?", userId)?.prefs);
}

/** Office default merged with the person's own settings. Pass null (e.g. on /login) for the office default. */
export function getPrefs(userId: string | null | undefined): Prefs {
  const office = parse(getSetting("appearance_default", ""));
  if (!userId) return sanitizePrefs(office);
  return mergePrefs(office, storedPrefs(userId));
}

/** Admin's office-wide custom CSS. */
export function officeCss(): string {
  return cleanCss(getSetting("appearance_office_css", ""));
}

export type SavedTheme = { id: string; name: string; prefs: Prefs; created_by: string | null; creator_name: string | null; shared: boolean; created_at: number; mine: boolean };

/** Themes the person can see: their own plus everyone's shared ones. */
export function listThemes(userId: string): SavedTheme[] {
  return all<{ id: string; name: string; prefs: string; created_by: string | null; creator_name: string | null; shared: number; created_at: number }>(
    `SELECT t.*, u.name AS creator_name FROM themes t LEFT JOIN users u ON u.id = t.created_by
     WHERE t.created_by = ? OR t.shared = 1 ORDER BY t.created_at DESC`, userId,
  ).map((t) => ({ ...t, prefs: sanitizePrefs(parse(t.prefs)), shared: !!t.shared, mine: t.created_by === userId }));
}
