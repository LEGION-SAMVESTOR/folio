"use client";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import type { User } from "@/lib/types";
import { isActionError } from "@/lib/safe-action";

import { fillOf } from "@/lib/appearance";
import { cx } from "@/lib/cx";
export { cx };

export function Avatar({ user, size = 20, ring = false }: { user?: Pick<User, "name" | "color" | "avatar"> | null; size?: number; ring?: boolean }) {
  if (!user) return <span style={{ width: size, height: size }} className="inline-block rounded-full bg-active" />;
  const initials = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span
      title={user.name}
      className={cx("inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold", ring && "ring-2 ring-[var(--bg)]")}
      style={{ width: size, height: size, ...fillOf(user.color), fontSize: Math.max(9, size * 0.42) }}
    >
      {user.avatar ? <img src={user.avatar} alt="" className="h-full w-full rounded-full object-cover" /> : initials}
    </span>
  );
}

export function AvatarStack({ users, size = 20, max = 4 }: { users: (Pick<User, "name" | "color" | "avatar"> | undefined)[]; size?: number; max?: number }) {
  const list = users.filter(Boolean) as Pick<User, "name" | "color" | "avatar">[];
  return (
    <span className="inline-flex items-center">
      {list.slice(0, max).map((u, i) => (
        <span key={i} style={{ marginLeft: i ? -size * 0.3 : 0 }}><Avatar user={u} size={size} ring /></span>
      ))}
      {list.length > max && <span className="ml-1 text-xs text-muted">+{list.length - max}</span>}
    </span>
  );
}

// Open popups (modals, menus) form a stack: only the topmost reacts to outside clicks and Escape,
// so picking from a menu inside a dialog doesn't close the dialog.
const layers: number[] = [];
let layerSeq = 0;

export function useClickOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void, active = true) {
  const cbRef = useRef(cb);
  cbRef.current = cb;
  useEffect(() => {
    if (!active) return;
    const id = ++layerSeq;
    layers.push(id);
    const isTop = () => layers[layers.length - 1] === id;
    const h = (e: MouseEvent) => {
      if (!isTop()) return;
      if (ref.current && !ref.current.contains(e.target as Node)) cbRef.current();
    };
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !isTop()) return;
      e.stopPropagation();
      cbRef.current();
    };
    const t = setTimeout(() => document.addEventListener("mousedown", h), 0);
    document.addEventListener("keydown", k);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
      const i = layers.indexOf(id);
      if (i >= 0) layers.splice(i, 1);
    };
  }, [ref, active]);
}

/** Popover anchored to a trigger; content rendered in a portal and kept on screen. */
export function Popover({
  trigger, children, open, onOpenChange, align = "start", width, disabled, onOpen, block,
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  open?: boolean; onOpenChange?: (o: boolean) => void; align?: "start" | "end"; width?: number; disabled?: boolean; onOpen?: () => void; block?: boolean;
}) {
  const [inner, setInner] = useState(false);
  const isOpen = open ?? inner;
  const set = useCallback((o: boolean) => { if (o) onOpen?.(); (onOpenChange ?? setInner)(o); }, [onOpenChange, onOpen]);
  const anchor = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useClickOutside(panel, () => set(false), isOpen);
  useLayoutEffect(() => {
    if (!isOpen || !anchor.current) return;
    const place = () => {
      const r = anchor.current!.getBoundingClientRect();
      const pw = panel.current?.offsetWidth ?? width ?? 220;
      const ph = panel.current?.offsetHeight ?? 200;
      let left = align === "end" ? r.right - pw : r.left;
      left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
      let top = r.bottom + 4;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 4);
      setPos({ top, left });
    };
    place();
    const id = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { cancelAnimationFrame(id); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [isOpen, align, width]);
  return (
    <>
      <span ref={anchor} className={block ? "flex w-full min-w-0" : "inline-flex max-w-full"}>{trigger({ open: isOpen, toggle: () => !disabled && set(!isOpen) })}</span>
      {isOpen && typeof document !== "undefined" && createPortal(
        <div ref={panel} className="menu fixed z-[1000] max-h-[70vh] overflow-auto" style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}>
          {typeof children === "function" ? children(() => set(false)) : children}
        </div>,
        document.body,
      )}
    </>
  );
}

export function MenuItem({ icon, children, onClick, danger, active, right, disabled }: {
  icon?: ReactNode; children: ReactNode; onClick?: () => void; danger?: boolean; active?: boolean; right?: ReactNode; disabled?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} className={cx("menu-item", danger && "text-danger", disabled && "opacity-40")} data-active={active} onClick={onClick}>
      {icon && <span className="flex w-4 justify-center text-muted">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {right}
    </button>
  );
}

export function Modal({ open, onClose, children, width = 560, title }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; title?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, onClose, open);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="modal-back fixed inset-0 z-[900] flex items-start justify-center bg-black/40 px-4 pt-[12vh] max-md:px-2 max-md:pt-3">
      <div ref={ref} className="modal max-h-[80vh] w-full overflow-auto max-md:max-h-[calc(100dvh-24px)] rounded-xl bg-elevated shadow-2xl" style={{ maxWidth: width, boxShadow: "var(--shadow)" }}>
        {title && (
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <div className="font-semibold">{title}</div>
            <button title="Close" className="icon-btn" onClick={onClose}><X size={16} /></button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ---- toasts ----
type Toast = { id: number; text: string; kind: "info" | "error" };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-[calc(var(--mobile-bar,0px)+16px)] left-1/2 z-[2000] flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={cx("toast pointer-events-auto rounded-lg px-4 py-2 text-sm shadow-lg", t.kind === "error" ? "bg-danger text-[var(--danger-fg)]" : "bg-fg text-bg")}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Runs a server action and turns thrown errors into toasts. */
export function useAction() {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setPending(true);
    try {
      const r = await fn();
      if (isActionError(r)) throw new Error(r.__folioError);
      if (ok) toast(ok);
      return (r === undefined ? true : r) as T;
    } catch (e) {
      const msg = (e as Error).message || "Something went wrong";
      toast(/failed to fetch|networkerror|load failed/i.test(msg) ? "Can't reach Folio. Check your connection and try again." : msg.includes("digest") ? "Something went wrong" : msg, "error");
      return undefined;
    } finally {
      setPending(false);
    }
  }, [toast]);
  return { run, pending };
}

export function SelectList<T extends { id: string; label: string }>({
  items, value, onPick, render, multi, placeholder = "Search…",
}: {
  items: T[]; value: string | string[] | null; onPick: (id: string) => void; render?: (i: T) => ReactNode; multi?: boolean; placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const list = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase()));
  const isOn = (id: string) => (Array.isArray(value) ? value.includes(id) : value === id);
  return (
    <div className="w-[240px]">
      {items.length > 6 && (
        <input
          autoFocus className="input mb-1" placeholder={placeholder} value={q}
          onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === "Enter" && list[hi]) onPick(list[hi].id);
          }}
        />
      )}
      {list.map((i, idx) => (
        <button key={i.id} type="button" className="menu-item" data-active={idx === hi} onMouseEnter={() => setHi(idx)} onClick={() => onPick(i.id)}>
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{render ? render(i) : i.label}</span>
          {(multi || isOn(i.id)) && <Check size={14} className={isOn(i.id) ? "text-accent" : "opacity-0"} />}
        </button>
      ))}
      {!list.length && <div className="px-2 py-1 text-sm text-faint">No matches</div>}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-muted">
      {icon && <div className="text-faint">{icon}</div>}
      <div className="font-medium text-fg">{title}</div>
      {children && <div className="max-w-sm text-sm">{children}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-subtle px-1 text-[11px] text-muted">{children}</kbd>;
}
