"use client";
// Folio's own tooltips. Every title="" (and the name of an icon-only button) shows at once instead of after the
// browser's second-long wait. The browser's own is held back by taking the title off while the pointer is there.
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const DELAY = 120;
type Tip = { text: string; el: HTMLElement };

function labelOf(el: HTMLElement): string {
  const title = el.getAttribute("title");
  if (title) return title;
  // an icon on its own: say its name
  return el.matches("button, a") && !el.textContent?.trim() ? el.getAttribute("aria-label") ?? "" : "";
}

export function Tooltips() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let el: HTMLElement | null = null, held = "", named = false, timer = 0, shown = false, lastShown = 0, muted: Element | null = null;
    const watch = new MutationObserver(() => {
      // the title changed under the pointer (Mark as done → Reopen): show the new one
      const t = el?.getAttribute("title");
      if (!el || !t) return;
      held = t; el.removeAttribute("title");
      if (shown) setTip({ text: t, el });
    });
    const leave = () => {
      clearTimeout(timer);
      watch.disconnect();
      if (el && held && !el.hasAttribute("title")) el.setAttribute("title", held);
      if (el && named) el.removeAttribute("aria-label");
      if (shown) lastShown = Date.now();
      el = null; held = ""; named = false; shown = false;
      setTip(null);
    };
    const enter = (next: HTMLElement) => {
      const text = labelOf(next);
      if (!text) return;
      el = next;
      held = next.getAttribute("title") ?? "";
      if (held) {
        next.removeAttribute("title");
        if (!next.hasAttribute("aria-label") && !next.textContent?.trim()) { next.setAttribute("aria-label", held); named = true; }
      }
      watch.observe(next, { attributes: true, attributeFilter: ["title"] });
      timer = window.setTimeout(() => { shown = true; setTip({ text: held || text, el: next }); }, Date.now() - lastShown < 400 ? 0 : DELAY);
    };
    const find = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[title]:not(iframe), button[aria-label], a[aria-label]") : null);
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const t = e.target as Element;
      if (el && el.contains(t) && (find(t) === null || find(t) === el || find(t)!.contains(el))) return;
      const next = find(t);
      if (muted && !muted.contains(t)) muted = null;
      leave();
      if (next && next !== muted) enter(next);
    };
    const focus = (e: FocusEvent) => {
      const t = e.target as HTMLElement;
      if (!t.matches?.(":focus-visible") || t.matches("input, textarea, select, [contenteditable]")) return;
      const next = find(t);
      if (next === t) { leave(); enter(t); }
    };
    // once it's been clicked the tip has done its job
    const press = () => { const was = el; leave(); muted = was; };
    const out = (e: PointerEvent) => { if (!e.relatedTarget) leave(); };
    const gone = setInterval(() => { if (el && !el.isConnected) leave(); }, 250);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", leave);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", leave, true);
    document.addEventListener("scroll", leave, true);
    window.addEventListener("blur", leave);
    return () => {
      leave(); clearInterval(gone);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", leave);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", leave, true);
      document.removeEventListener("scroll", leave, true);
      window.removeEventListener("blur", leave);
    };
  }, []);

  useLayoutEffect(() => {
    const b = box.current;
    if (!tip || !b) return;
    const r = tip.el.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
    const side = !!tip.el.closest("aside[data-rail]");
    const x = side ? r.right + 8 : r.left + r.width / 2 - w / 2;
    const y = side ? r.top + r.height / 2 - h / 2 : r.bottom + 6 + h > innerHeight ? r.top - h - 6 : r.bottom + 6;
    b.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 6))}px`;
    b.style.top = `${Math.max(6, y)}px`;
  }, [tip]);

  if (!tip) return null;
  return <div ref={box} role="tooltip" className="no-print pointer-events-none fixed left-0 top-0 z-[2500] max-w-[280px] whitespace-pre-line break-words rounded-[var(--radius-sm)] bg-fg px-2 py-1 text-xs font-medium leading-snug text-bg shadow-lg">{tip.text}</div>;
}
