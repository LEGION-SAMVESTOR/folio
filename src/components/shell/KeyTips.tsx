"use client";
// Like Word: tap Alt and every option in the sidebar shows the key that opens it.
import { useEffect, useState } from "react";
import { cx } from "../ui";
import { assignKeys } from "@/lib/keytips";

type Spot = { key: string; el: HTMLElement; x: number; y: number; hidden: boolean };

function collect(): Spot[] {
  const bar = document.querySelector<HTMLElement>("aside.sidebar");
  if (!bar) return [];
  const els = [...bar.querySelectorAll<HTMLElement>("a[href], button[data-keytip]")].filter((e) => e.offsetParent !== null);
  const keys = assignKeys(els.map((e) => e.dataset.keytip || e.getAttribute("href") || ""));
  return els.map((el, i) => {
    const r = el.getBoundingClientRect();
    const clip = (el.closest<HTMLElement>("[data-keytip-scroll]") ?? bar).getBoundingClientRect();
    // over the option's icon; after a section's arrow, so its name stays readable
    const section = el.dataset.keytip?.startsWith("section:");
    const mark = section ? el.lastElementChild : el.querySelector(".sidebar-icon") ?? el.firstElementChild;
    const m = (mark ?? el).getBoundingClientRect();
    const mid = r.top + r.height / 2;
    return { key: keys[i], el, x: section ? m.right + 14 : m.left + m.width / 2, y: mid, hidden: mid < clip.top || mid > clip.bottom };
  }).filter((s) => s.key);
}

export function KeyTips() {
  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [typed, setTyped] = useState("");
  const on = !!spots;

  useEffect(() => {
    let armed = false;
    const down = (e: KeyboardEvent) => {
      if (e.key === "Alt" && !e.ctrlKey && !e.shiftKey && !e.metaKey) { if (!e.repeat) armed = true; e.preventDefault(); } else armed = false;
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== "Alt" || !armed) return;
      armed = false;
      e.preventDefault(); // or the browser opens its own menu
      setTyped("");
      setSpots((s) => {
        if (s || !matchMedia("(min-width: 768px)").matches || document.querySelector(".modal-back")) return null;
        const found = collect();
        return found.length ? found : null;
      });
    };
    const off = () => { armed = false; };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("wheel", off, { capture: true, passive: true });
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("pointerdown", off, true);
      window.removeEventListener("wheel", off, true);
      window.removeEventListener("blur", off);
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    let buffer = "";
    const close = () => { setSpots(null); setTyped(""); };
    const again = () => setSpots(collect());
    const key = (e: KeyboardEvent) => {
      if (e.key === "Alt" || e.key === "Shift") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return close();
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === "Escape") return close();
      if (e.key === "Backspace") { buffer = ""; return setTyped(""); }
      if (e.key.length !== 1) return;
      const now = collect(), next = buffer + e.key.toUpperCase();
      const hit = now.find((s) => s.key === next);
      if (!hit) { buffer = now.some((s) => s.key.startsWith(next)) ? next : ""; return setTyped(buffer); }
      buffer = "";
      hit.el.click();
      // folding a section keeps the keys up, so what's inside can be picked next
      if (hit.el.hasAttribute("aria-expanded")) { setTyped(""); setTimeout(again, 60); } else close();
    };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", again, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", again, true);
    };
  }, [on]);

  if (!spots) return null;
  return (
    <div className="no-print pointer-events-none fixed inset-0 z-[2400]" aria-hidden>
      {spots.filter((s) => !s.hidden).map((s) => (
        <kbd key={s.key} style={{ left: s.x, top: s.y }} className={cx("fixed flex h-[18px] min-w-[18px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[4px] bg-fg px-1 font-sans text-[11px] font-semibold leading-none text-bg shadow-md", typed && !s.key.startsWith(typed) && "opacity-30")}>{s.key}</kbd>
      ))}
    </div>
  );
}
