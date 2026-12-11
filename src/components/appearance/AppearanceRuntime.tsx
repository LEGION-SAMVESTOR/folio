"use client";
// Mounted once in the root layout. Seeds the live store from the server-rendered prefs,
// keeps <html> (dark class, data-* attributes) in step with live edits, writes the live
// CSS override while the settings page previews changes, and renders the background.
import { useEffect, useMemo, useState } from "react";
import { prefsToCss, prefsToDataAttrs, type Mode, type Prefs } from "@/lib/appearance";
import { blend } from "@/lib/motion";
import { Background } from "./Background";
import { CartoonPictures } from "./CartoonPictures";
import { seedAppearance, useLiveAppearance } from "./store";

export const resolveDark = (mode: Mode) =>
  mode === "dark" || (mode === "system" && typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);

export const isSafeMode = () => typeof location !== "undefined" && new URLSearchParams(location.search).get("safe") === "1";

export function applyModeToDocument(mode: Mode) {
  const html = document.documentElement;
  html.dataset.mode = mode;
  const dark = resolveDark(mode);
  if (html.classList.contains("dark") !== dark) {
    const swap = () => {
      html.classList.toggle("dark", dark);
      window.dispatchEvent(new Event("folio-theme"));
    };
    // only a change the person sees happening is blended, not putting the theme right while the page opens
    if ("booted" in html.dataset) blend(swap); else swap();
  }
}

export function AppearanceRuntime({ prefs: serverPrefs, officeCss }: { prefs: Prefs; officeCss: string }) {
  const live = useLiveAppearance();
  useEffect(() => { seedAppearance(serverPrefs, officeCss); }, [serverPrefs, officeCss]);
  const prefs = live?.prefs ?? serverPrefs;
  const pictures = prefs.style === "cartoon" && prefs.pictures.mode !== "off" ? prefs.pictures[prefs.cartoon] : [];
  const mode = prefs.theme.mode;

  // light / dark / system — follow the OS live when on "system"
  const [dark, setDark] = useState(mode === "dark");
  useEffect(() => {
    const apply = () => { applyModeToDocument(mode); setDark(resolveDark(mode)); };
    apply();
    if (mode !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [mode, serverPrefs]);

  // the app is running: lift the opening screen
  useEffect(() => { document.documentElement.dataset.booted = ""; }, []);

  // data-* attributes that appearance.css keys off
  const attrs = useMemo(() => prefsToDataAttrs(prefs), [prefs]);
  useEffect(() => {
    const html = document.documentElement;
    for (const [k, v] of Object.entries(attrs)) html.setAttribute(k, v);
  }, [attrs, serverPrefs]);

  // personal + office custom CSS: patch the server-rendered tags in place (skipped in ?safe=1)
  useEffect(() => {
    if (!live || isSafeMode()) return;
    const mine = document.getElementById("folio-custom-css");
    if (mine && mine.textContent !== live.customCss) mine.textContent = live.customCss;
    const office = document.getElementById("folio-office-css");
    if (office && office.textContent !== live.officeCss) office.textContent = live.officeCss;
  }, [live]);

  const liveCss = useMemo(() => {
    if (!live || live.prefs === serverPrefs) return "";
    const css = prefsToCss(live.prefs);
    return css === prefsToCss(serverPrefs) ? "" : css;
  }, [live, serverPrefs]);

  return (
    <>
      <style id="folio-appearance-live" dangerouslySetInnerHTML={{ __html: liveCss }} />
      <Background bg={prefs.background} dark={dark} />
      {pictures.length > 0 && <CartoonPictures urls={pictures} mode={prefs.pictures.mode} motion={prefs.motion} />}
    </>
  );
}
