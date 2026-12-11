// Small browser-side helpers for movement. The person's Motion setting sits on <html data-motion>;
// the device's "reduce motion" setting always wins over it.
import type { Motion } from "./appearance";

export function motionLevel(): Motion {
  if (typeof document === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return "off";
  const m = document.documentElement.dataset.motion;
  return m === "off" || m === "playful" ? m : "subtle";
}

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const BOUNCE = "cubic-bezier(0.34, 1.5, 0.5, 1)";

/** Fade and slide something in: a page from a little below, a new entry from just above. */
export function slideIn(el: Element | null | undefined, from: "below" | "above" = "below") {
  const level = motionLevel();
  if (!el || level === "off") return;
  const y = (level === "playful" ? 16 : 7) * (from === "below" ? 1 : -1);
  el.animate(
    [{ opacity: 0, translate: `0 ${y}px`, ...(level === "playful" && { scale: "0.985" }) }, { opacity: 1, translate: "0 0", ...(level === "playful" && { scale: "1" }) }],
    { duration: level === "playful" ? 280 : 200, easing: level === "playful" ? BOUNCE : EASE },
  );
}

type Doc = Document & { startViewTransition?: (fn: () => void) => { finished: Promise<void> } };
let blending = false;
/** Cross-fade the whole window across a change of look. `change` must update the page synchronously. */
export function blend(change: () => void) {
  const doc = typeof document === "undefined" ? null : (document as Doc);
  if (!doc?.startViewTransition || blending || doc.hidden || motionLevel() === "off") return change();
  blending = true;
  // `finished` can reject when the browser skips the animation; the change itself still happens
  doc.startViewTransition(change).finished.catch(() => {}).finally(() => { blending = false; });
}

/** Tasks finished in this window a moment ago, so whichever row shows up next can play the tick. */
const done = new Map<string, number>();
export const markDone = (id: string) => { done.set(id, Date.now()); };
export const unmarkDone = (id: string) => { done.delete(id); };
export const justDone = (id: string) => Date.now() - (done.get(id) ?? 0) < 3000;
