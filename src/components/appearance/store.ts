"use client";
// Client-side copy of the person's appearance prefs. The root layout seeds it with the
// server-rendered prefs; the settings page writes to it for live preview, and
// AppearanceRuntime reflects every change onto <html> immediately.
import { useSyncExternalStore } from "react";
import { sanitizePrefs, type Prefs } from "@/lib/appearance";

type State = { prefs: Prefs; dirty: boolean; customCss: string; officeCss: string };
let state: State | null = null;
const subs = new Set<() => void>();

export function seedAppearance(prefs: Prefs, officeCss: string) {
  // A server refresh after a save hands us the same prefs back; only reseed while nothing is pending.
  if (state && state.dirty) return;
  state = { prefs, dirty: false, customCss: prefs.customCss, officeCss };
  subs.forEach((f) => f());
}

export function setLivePrefs(next: Prefs | ((p: Prefs) => Prefs)) {
  if (!state) return;
  const prefs = sanitizePrefs(typeof next === "function" ? next(state.prefs) : next);
  state = { ...state, prefs, dirty: true, customCss: prefs.customCss };
  subs.forEach((f) => f());
}

export function setLiveOfficeCss(css: string) {
  if (!state) return;
  state = { ...state, officeCss: css, dirty: true };
  subs.forEach((f) => f());
}

/** Mark the live state as saved so the next server refresh can take over again. */
export function markSaved() {
  if (state) state = { ...state, dirty: false };
}

export const getLive = () => state;

function subscribe(f: () => void) {
  subs.add(f);
  return () => { subs.delete(f); };
}

export function useLiveAppearance(): State | null {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
