// Light / dark / system switch. The choice lives in the person's appearance prefs (DB), so it
// follows them to any device; the root layout renders it server-side with no flash.
import { setThemeMode } from "@/app/actions/appearance";
import { applyModeToDocument } from "@/components/appearance/AppearanceRuntime";
import { getLive, setLivePrefs, markSaved } from "@/components/appearance/store";

export type Theme = "light" | "dark" | "system";

export function getTheme(): Theme {
  if (typeof document === "undefined") return "system";
  const m = getLive()?.prefs.theme.mode ?? document.documentElement.dataset.mode;
  return m === "light" || m === "dark" ? m : "system";
}

export function applyTheme(t: Theme) {
  applyModeToDocument(t);
  setLivePrefs((p) => ({ ...p, theme: { ...p.theme, mode: t } }));
  void setThemeMode(t).then(() => markSaved()).catch(() => {});
}

export function isDark() {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}
