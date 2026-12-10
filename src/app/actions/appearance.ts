"use server";
import { safe } from "@/lib/safe-action";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireMe } from "@/lib/server/session";
import { get, now, run, setSetting, uid } from "@/lib/db";
import { cleanCss, sanitizePrefs, WORKFLOW_KEYS, type Mode } from "@/lib/appearance";
import { getPrefs } from "@/lib/server/appearance";

const refresh = () => revalidatePath("/", "layout");

function store(userId: string, prefs: unknown) {
  const clean = sanitizePrefs(prefs);
  run(
    "INSERT INTO user_prefs (user_id, prefs, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET prefs = excluded.prefs, updated_at = excluded.updated_at",
    userId, JSON.stringify(clean), now(),
  );
  return clean;
}

/** Replace the person's appearance settings (validated and clamped). */
async function savePrefs__impl(prefs: unknown) {
  const me = await requireMe();
  store(me.id, prefs);
  refresh();
}

/** Just the light / dark / system switch — used by the quick toggle in the user menu. */
async function setThemeMode__impl(mode: Mode) {
  const me = await requireMe();
  if (!["light", "dark", "system"].includes(mode)) throw new Error("Unknown theme mode");
  const cur = getPrefs(me.id);
  store(me.id, { ...cur, theme: { ...cur.theme, mode } });
  refresh();
}

/** Forget personal settings; the person falls back to the office default. */
async function resetPrefs__impl() {
  const me = await requireMe();
  run("DELETE FROM user_prefs WHERE user_id = ?", me.id);
  refresh();
}

async function saveTheme__impl(name: string, prefs: unknown, shared = false) {
  const me = await requireMe();
  const n = String(name ?? "").trim().slice(0, 60);
  if (!n) throw new Error("Give the theme a name");
  const id = uid();
  run("INSERT INTO themes (id, name, prefs, created_by, shared, created_at) VALUES (?,?,?,?,?,?)", id, n, JSON.stringify(sanitizePrefs(prefs)), me.id, shared ? 1 : 0, now());
  refresh();
  return id;
}

function ownTheme(id: string, userId: string, isAdmin: boolean) {
  const t = get<{ created_by: string | null }>("SELECT created_by FROM themes WHERE id = ?", id);
  if (!t) throw new Error("Theme not found");
  if (t.created_by !== userId && !isAdmin) throw new Error("Only the person who saved this theme can change it");
}

async function deleteTheme__impl(id: string) {
  const me = await requireMe();
  ownTheme(id, me.id, !!me.is_admin);
  run("DELETE FROM themes WHERE id = ?", id);
  refresh();
}

async function setThemeShared__impl(id: string, shared: boolean) {
  const me = await requireMe();
  ownTheme(id, me.id, !!me.is_admin);
  run("UPDATE themes SET shared = ? WHERE id = ?", shared ? 1 : 0, id);
  refresh();
}

/** Copy a saved theme onto the person's settings, keeping their own sidebar / landing / task-view choices. */
async function applyTheme__impl(id: string) {
  const me = await requireMe();
  const t = get<{ prefs: string; created_by: string | null; shared: number }>("SELECT prefs, created_by, shared FROM themes WHERE id = ?", id);
  if (!t || (t.created_by !== me.id && !t.shared)) throw new Error("Theme not found");
  let themePrefs: Record<string, unknown> = {};
  try { themePrefs = JSON.parse(t.prefs); } catch {}
  const cur = getPrefs(me.id) as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = { ...sanitizePrefs(themePrefs) };
  for (const k of WORKFLOW_KEYS) next[k] = cur[k];
  return store(me.id, next);
}

/** Admin: make these settings what everyone without personal settings sees. Pass null to clear. */
async function setOfficeDefault__impl(prefs: unknown | null) {
  await requireAdmin();
  setSetting("appearance_default", prefs == null ? "" : JSON.stringify(sanitizePrefs(prefs)));
  refresh();
}

async function setOfficeCss__impl(css: string) {
  await requireAdmin();
  setSetting("appearance_office_css", cleanCss(css));
  refresh();
}

export const savePrefs = safe(savePrefs__impl);
export const setThemeMode = safe(setThemeMode__impl);
export const resetPrefs = safe(resetPrefs__impl);
export const saveTheme = safe(saveTheme__impl);
export const deleteTheme = safe(deleteTheme__impl);
export const setThemeShared = safe(setThemeShared__impl);
export const applyTheme = safe(applyTheme__impl);
export const setOfficeDefault = safe(setOfficeDefault__impl);
export const setOfficeCss = safe(setOfficeCss__impl);
