"use client";
// Task beside the list. Clicking a task in a list or board opens it here instead of leaving the page
// (wide screens, and only while the person has "Side panel" switched on).
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import { motionLevel } from "@/lib/motion";
import { NAV_CANCEL } from "@/components/shell/PageStage";
import type { TaskPageData } from "@/lib/server/taskpage";

const TaskDetail = dynamic(() => import("@/app/(app)/tasks/[id]/TaskDetail").then((m) => m.TaskDetail), { ssr: false });

type Ctx = { current: string | null; open: (id: string) => void; close: () => void; enabled: boolean; setEnabled: (v: boolean) => void; stamp: number };
const PanelCtx = createContext<Ctx | null>(null);
export const useTaskPanel = () => useContext(PanelCtx);

const WIDE = "(min-width: 1024px)";
const KEY = "folio-task-panel";

/** `stamp` changes whenever the server re-renders the layout (after any save), which tells the panel to reload. */
export function TaskPanelProvider({ stamp, children }: { stamp: number; children: ReactNode }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [enabled, setEnabledState] = useState(true);
  const pathname = usePathname();
  useEffect(() => setCurrent(null), [pathname]);
  useEffect(() => { try { setEnabledState(localStorage.getItem(KEY) !== "0"); } catch {} }, []);
  const setEnabled = useCallback((v: boolean) => {
    setEnabledState(v);
    if (!v) setCurrent(null);
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch {}
  }, []);
  const value = useMemo<Ctx>(() => ({ current, open: setCurrent, close: () => setCurrent(null), enabled, setEnabled, stamp }), [current, enabled, setEnabled, stamp]);
  return <PanelCtx.Provider value={value}>{children}</PanelCtx.Provider>;
}

/** This click stays on the page, so no placeholder should appear. Runs after the page's own click listener has seen it. */
const noNav = () => { setTimeout(() => window.dispatchEvent(new Event(NAV_CANCEL))); };

/** A link to a task that opens the side panel when it can, and the full page otherwise (phones, Ctrl+click…). */
export function TaskLink({ id, onClick, ...rest }: { id: string } & Omit<ComponentProps<typeof Link>, "href">) {
  const panel = useTaskPanel();
  return (
    <Link href={`/tasks/${id}`} {...rest} onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented) return noNav();
      if ( !panel?.enabled || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!window.matchMedia(WIDE).matches) return;
      e.preventDefault();
      panel.open(id);
      noNav();
    }} />
  );
}

export function TaskPanel() {
  const panel = useTaskPanel()!;
  const { current, close, stamp } = panel;
  const [data, setData] = useState<TaskPageData | null>(null);
  const [error, setError] = useState("");
  const seen = useRef<string | null>(null);
  // keep the panel around for a moment after closing so it can slide away
  const [leaving, setLeaving] = useState<string | null>(null);
  const before = useRef<string | null>(null);
  useEffect(() => {
    const was = before.current;
    before.current = current;
    if (current || !was || motionLevel() === "off") return;
    setLeaving(was);
    const t = setTimeout(() => setLeaving(null), 150);
    return () => { clearTimeout(t); setLeaving(null); };
  }, [current]);

  useEffect(() => {
    if (!current) { seen.current = null; return; }
    const first = seen.current !== current;
    seen.current = current;
    setError("");
    const ctl = new AbortController();
    fetch(`/api/task-panel/${current}${first ? "?opened" : ""}`, { signal: ctl.signal })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setData(j); })
      .catch((e) => { if (e.name !== "AbortError") { setData(null); setError(e.message || "Couldn't open this task"); } });
    return () => ctl.abort();
  }, [current, stamp]);

  useEffect(() => {
    if (!current) return;
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== "Escape" || e.defaultPrevented || el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || document.querySelector(".menu, .modal-back")) return;
      close();
    };
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [current, close]);

  const shown = current ?? leaving;
  if (!shown) return null;
  const ready = data && data.task.id === shown ? data : null;
  return (
    <aside data-leaving={current ? undefined : ""} inert={!current} className="task-panel no-print flex h-full w-[min(680px,50vw)] shrink-0 flex-col border-l border-line bg-bg max-lg:hidden max-xl:absolute max-xl:inset-y-0 max-xl:right-0 max-xl:z-30 max-xl:w-[min(680px,72vw)] max-xl:shadow-2xl" aria-label="Task">
      <div className="flex items-center gap-1 border-b border-line px-3 py-2">
        <button className="icon-btn h-8 w-8" title="Close (Esc)" onClick={close}><X size={16} /></button>
        <Link href={`/tasks/${shown}`} className="btn h-8 text-muted"><Maximize2 size={14} />Open full page</Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {ready ? <TaskDetail key={shown} {...ready} panel={{ close, open: panel.open }} />
          : <div className="p-10 text-sm text-muted">{error || "Loading…"}</div>}
      </div>
    </aside>
  );
}
