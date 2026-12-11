"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { deleteView, updateView } from "@/app/actions/custom";
import type { SavedView } from "@/lib/savedviews";
import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Briefcase, CalendarDays, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Copy, Database, FileText, Filter, Home, Inbox, LayoutTemplate, Lock, LogOut,
  Monitor, Moon, MoreHorizontal, Plus, Search, Settings, Star, Sun, Trash2, Users, CheckSquare, Link2, UserRound, ClipboardCheck, ListTodo, Palette,
  Keyboard, KeyRound, Bookmark, Hash, Library, Notebook, StickyNote,
} from "lucide-react";
import { useSession } from "../session";
import { Avatar, cx, MenuItem, Popover, useAction } from "../ui";
import { createPage, duplicatePage, movePage, setPrivate, trashPage } from "@/app/actions/pages";
import { createNote } from "@/app/actions/kb";
import { toggleFavorite } from "@/app/actions/social";
import { logout } from "@/app/actions/auth";
import { applyTheme, getTheme, type Theme } from "./theme";
import type { TreePage } from "@/lib/server/queries";

type Fav = { target_type: string; target_id: string; title: string | null; icon: string | null; client_color: string | null };

/** true while the sidebar is drawn as the slim icon rail (icons-only display, or collapsed). */
const RailCtx = createContext(false);
const useRail = () => useContext(RailCtx);

/** Follows <html data-sidebar-display>, so changes made on the Appearance page apply at once. */
function useSidebarDisplay(): "both" | "icons" | "labels" {
  const read = () => (typeof document === "undefined" ? "both" : (document.documentElement.dataset.sidebarDisplay as "both" | "icons" | "labels") || "both");
  const [v, setV] = useState<"both" | "icons" | "labels">("both");
  useEffect(() => {
    setV(read());
    const mo = new MutationObserver(() => setV(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar-display"] });
    return () => mo.disconnect();
  }, []);
  return v;
}

export function Sidebar({ pages, favorites, unread, requests = 0, workspace, sections }: { pages: TreePage[]; favorites: Fav[]; unread: number; requests?: number; workspace: string; sections?: string[] }) {
  const { me } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktop, setDesktop] = useState(true);
  const display = useSidebarDisplay();
  const pathname = usePathname();
  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    const show = () => setMobileOpen(true); // the phone bar's Menu button
    window.addEventListener("folio-menu", show);
    return () => window.removeEventListener("folio-menu", show);
  }, []);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem("folio-sidebar") === "0"); } catch {}
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const mq = window.matchMedia("(min-width: 768px)");
    const on = () => setDesktop(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const toggle = (v: boolean) => { setCollapsed(v); try { localStorage.setItem("folio-sidebar", v ? "0" : "1"); } catch {} };

  // On phones the sidebar is a full drawer; on desktop it's a rail when icons-only or collapsed.
  const rail = desktop && (collapsed || display === "icons");

  const { workspaceRoots, privateRoots, children } = useMemo(() => {
    const children = new Map<string | null, TreePage[]>();
    const ids = new Set(pages.map((p) => p.id));
    for (const p of pages) {
      const key = p.parent_id && ids.has(p.parent_id) ? p.parent_id : null;
      if (p.parent_id && !ids.has(p.parent_id)) continue; // parent hidden/trashed
      if (!children.has(key)) children.set(key, []);
      children.get(key)!.push(p);
    }
    const roots = children.get(null) ?? [];
    return {
      workspaceRoots: roots.filter((p) => p.visibility === "workspace"),
      privateRoots: roots.filter((p) => p.visibility === "private"),
      children,
    };
  }, [pages]);

  const order = (sections ?? ["home", "inbox", "tasks", "checkins", "clients", "day", "team", "favorites", "kb", "pages", "templates", "trash"]);
  const on = (id: string) => order.includes(id);
  const work = (ids: string[]) => ids.filter(on);
  const workIds = work(["tasks", "checkins", "clients", "day", "team"]);
  const firstWork = order.find((x) => workIds.includes(x));
  const blocks: Record<string, ReactNode> = {
    // all work links sit in one "Work" section, in the person's chosen order
    [firstWork ?? "__none"]: workIds.length ? (
      <Section title="Work">
        {workIds.sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((id) => <Fragment key={id}>{{
          tasks: <><NavLink href="/tasks" icon={<CheckSquare size={16} />} exact>My tasks</NavLink><NavLink href="/tasks/all" icon={<Users size={16} />}>All tasks</NavLink><NavLink href="/todos" icon={<ListTodo size={16} />}>Personal to-dos</NavLink></>,
          checkins: <NavLink href="/checkins" icon={<ClipboardCheck size={16} />}>Check-ins</NavLink>,
          clients: <NavLink href="/clients" icon={<Briefcase size={16} />}>Clients</NavLink>,
          day: <NavLink href="/day" icon={<CalendarDays size={16} />}>My day</NavLink>,
          team: <NavLink href="/team" icon={<UserRound size={16} />}>Team day</NavLink>,
        }[id]}</Fragment>)}
        <SavedViews />
      </Section>
    ) : null,
    favorites: favorites.length > 0 ? (
      <Section title="Favorites">
        {favorites.map((f) => (
          <NavLink key={f.target_type + f.target_id}
            href={f.target_type === "page" ? `/p/${f.target_id}` : f.target_type === "task" ? `/tasks/${f.target_id}` : `/clients/${f.target_id}`}
            icon={f.target_type === "page" ? <span className="w-4 text-center">{f.icon || <FileText size={16} />}</span> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: f.client_color ?? "#999" }} />}>
            {f.title || "Untitled"}
          </NavLink>
        ))}
      </Section>
    ) : null,
    kb: (
      <Section title="Knowledge Base" action={<NewNoteButton />}>
        <NavLink href="/kb" icon={<Library size={16} />} exact>Knowledge base</NavLink>
        <NavLink href="/kb/all" icon={<StickyNote size={16} />}>All notes</NavLink>
        <NavLink href="/kb/notebooks" icon={<Notebook size={16} />}>Notebooks</NavLink>
        <NavLink href="/kb/topics" icon={<Hash size={16} />}>Topics</NavLink>
        <NavLink href="/kb/saved" icon={<Bookmark size={16} />}>Saved notes</NavLink>
      </Section>
    ),
    pages: (
      <>
        <Section title="Workspace" action={<NewPageButton visibility="workspace" />}>
          {workspaceRoots.map((p) => <TreeItem key={p.id} page={p} childMap={children} depth={0} />)}
          {!workspaceRoots.length && !rail && <div className="px-2 py-1 text-faint">No pages yet</div>}
        </Section>
        <Section title="Private" action={<NewPageButton visibility="private" />}>
          {privateRoots.map((p) => <TreeItem key={p.id} page={p} childMap={children} depth={0} />)}
          {!privateRoots.length && !rail && <div className="px-2 py-1 text-faint">Only you can see pages here</div>}
        </Section>
      </>
    ),
  };

  return (
    <RailCtx.Provider value={rail}>
      <aside data-rail={rail || undefined} className={cx(
        "sidebar no-print group/sb flex h-full shrink-0 flex-col border-r border-line bg-sidebar text-[14px] transition-[width] duration-[var(--dur-fast,150ms)]",
        rail ? "w-[60px]" : "w-[var(--sidebar-w)]",
        "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:shadow-2xl max-md:transition-transform",
        !mobileOpen && "max-md:-translate-x-full",
      )}>
        {rail ? (
          <div className="flex flex-col items-center gap-1 px-2 pt-2">
            <UserMenu workspace={workspace} />
            {collapsed && (
              <button className="icon-btn h-7 w-7" title="Expand sidebar" onClick={() => toggle(false)}><ChevronsRight size={16} /></button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-1 px-2 pt-2">
            <UserMenu workspace={workspace} />
            <button className="icon-btn max-md:hidden opacity-0 group-hover/sb:opacity-100 focus-visible:opacity-100" title="Collapse sidebar" onClick={() => toggle(true)}><ChevronsLeft size={16} /></button>
          </div>
        )}
        <nav className={cx("mt-1 flex flex-col", rail ? "items-stretch px-2" : "px-2")}>
          <NavButton icon={<Search size={16} />} onClick={() => window.dispatchEvent(new Event("folio-quickfind"))} right={<span className="text-[11px] text-faint">Ctrl K</span>}>Search</NavButton>
          {on("home") && <NavLink href="/" icon={<Home size={16} />} exact>Home</NavLink>}
          {on("inbox") && <NavLink href="/inbox" icon={<Inbox size={16} />} badge={unread}>Inbox</NavLink>}
        </nav>

        <div data-keytip-scroll className={cx("mt-3 flex-1 overflow-y-auto pb-4", rail ? "px-2 [scrollbar-width:none]" : "px-2")}>
          {!firstWork && <SavedViews />}
          {order.map((id) => <Fragment key={id}>{blocks[id]}</Fragment>)}

          <div className={cx("mt-3", rail && "border-t border-line pt-2")}>
            {on("templates") && <NavLink href="/templates" icon={<LayoutTemplate size={16} />}>Templates</NavLink>}
            {on("trash") && <NavLink href="/trash" icon={<Trash2 size={16} />}>Trash</NavLink>}
            <NavLink href="/settings" icon={<Palette size={16} />}>Appearance</NavLink>
            <NavLink href="/shortcuts" icon={<Keyboard size={16} />}>Shortcuts</NavLink>
            {me.is_admin ? <NavLink href="/admin" icon={<Settings size={16} />} badge={requests}>Admin</NavLink> : null}
          </div>
        </div>
      </aside>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/30 md:hidden" onClick={() => setMobileOpen(false)} />}
    </RailCtx.Provider>
  );
}

function UserMenu({ workspace }: { workspace: string }) {
  const { me } = useSession();
  const router = useRouter();
  const rail = useRail();
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => setTheme(getTheme()), []);
  return (
    <Popover width={272} trigger={({ toggle }) => (
      rail ? (
        <button data-keytip="me" onClick={toggle} title={`${me.name} · ${workspace}`} className="flex h-9 w-9 items-center justify-center rounded-md hover:bg-hover">
          <Avatar user={me} size={24} />
        </button>
      ) : (
        <button data-keytip="me" onClick={toggle} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover">
          <Avatar user={me} size={22} />
          <span className="min-w-0 flex-1 truncate text-left font-medium">{me.name}</span>
          <span className="truncate text-xs text-faint">{workspace}</span>
        </button>
      )
    )}>
      {(close) => (
        <>
          <div className="px-2 py-1.5 text-xs text-faint">Theme</div>
          <div className="flex gap-1 px-1 pb-1">
            {([["light", <Sun key="l" size={14} />], ["dark", <Moon key="d" size={14} />], ["system", <Monitor key="s" size={14} />]] as const).map(([t, icon]) => (
              <button key={t} onClick={() => { applyTheme(t); setTheme(t); }}
                className={cx("btn flex-1 justify-center capitalize", theme === t && "bg-active")}>{icon}{t}</button>
            ))}
          </div>
          <div className="my-1 border-t border-line" />
          <MenuItem icon={<UserRound size={14} />} onClick={() => { close(); router.push(`/people/${me.id}`); }}>My profile</MenuItem>
          <MenuItem icon={<KeyRound size={14} />} onClick={() => { close(); router.push("/password"); }}>Change password</MenuItem>
          <MenuItem icon={<LogOut size={14} />} onClick={() => logout()}>Sign out</MenuItem>
        </>
      )}
    </Popover>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(true);
  const rail = useRail();
  const key = `folio-sidebar-closed:${title}`;
  useEffect(() => { try { setOpen(localStorage.getItem(key) !== "1"); } catch {} }, [key]);
  const toggle = () => {
    setOpen(!open);
    try { if (open) localStorage.setItem(key, "1"); else localStorage.removeItem(key); } catch {}
  };
  if (rail) {
    // a thin divider instead of the heading; sections can't be folded in the rail
    return (
      <div className="mt-2 border-t border-line pt-2 first:mt-0 first:border-t-0 first:pt-0" aria-label={title}>
        <div className="flex flex-col">{children}</div>
      </div>
    );
  }
  return (
    <div className="mt-3 first:mt-0">
      <div className="group/sec flex h-7 items-center pr-1 text-xs font-medium text-muted max-md:h-9">
        <button data-keytip={`section:${title}`} className="flex h-full min-w-0 flex-1 items-center gap-1 px-2 text-left transition-colors duration-[var(--dur-fast)] hover:text-fg" aria-expanded={open} title={`${open ? "Hide" : "Show"} ${title}`} onClick={toggle}>
          <span className="truncate">{title}</span>
          <ChevronDown size={14} style={{ color: "currentColor" }} className={cx("shrink-0 transition-transform duration-[var(--dur-fast)]", !open && "-rotate-90")} aria-hidden />
        </button>
        <span className="opacity-0 focus-within:opacity-100 group-hover/sec:opacity-100 max-md:opacity-100">{action}</span>
      </div>
      {open && <div className="mt-0.5 flex flex-col">{children}</div>}
    </div>
  );
}

function Badge({ n, rail }: { n: number; rail: boolean }) {
  if (!n) return null;
  return rail
    ? <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-[var(--danger)] ring-2 ring-[var(--bg-sidebar)]" />
    : <span className="rounded-full bg-[var(--danger)] px-1.5 text-[11px] font-semibold text-[var(--danger-fg)]">{n}</span>;
}

/** The person's own saved filters, under the work links. */
function SavedViews() {
  const { views } = useSession();
  const pathname = usePathname();
  const sp = useSearchParams();
  const here = (v: SavedView) => {
    const [path, q] = v.href.split("?");
    if (path !== pathname) return false;
    const want = new URLSearchParams(q), have = new URLSearchParams(sp.toString());
    return [...new Set([...want.keys(), ...have.keys()])].every((k) => want.get(k) === have.get(k));
  };
  if (!views.length) return null;
  return <div className="mt-1 flex flex-col border-t border-line pt-1">{views.map((v) => <SavedViewLink key={v.id} v={v} active={here(v)} />)}</div>;
}

function SavedViewLink({ v, active }: { v: SavedView; active: boolean }) {
  const rail = useRail();
  const { run } = useAction();
  const [name, setName] = useState<string | null>(null);
  if (rail) return (
    <Link href={v.href} title={v.name} aria-label={v.name} data-active={active || undefined} className={cx("sidebar-item relative mx-auto flex h-9 w-10 items-center justify-center rounded-[var(--radius-sm)] text-muted hover:bg-hover hover:text-fg", active && "bg-active text-fg")}>
      <span className="sidebar-icon flex justify-center"><Filter size={16} /></span>
    </Link>
  );
  if (name !== null) return (
    <input className="input my-0.5 h-[28px]" autoFocus aria-label="View name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()}
      onBlur={() => { if (name.trim() && name.trim() !== v.name) run(() => updateView(v.id, { name })); setName(null); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setName(null); }} />
  );
  return (
    <div className="group/view relative flex">
      <Link href={v.href} data-active={active || undefined} className={cx("sidebar-item flex h-[30px] min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-sm)] px-2 pr-8 text-muted transition-colors duration-[var(--dur-fast)] hover:bg-hover hover:text-fg", active && "bg-active font-medium text-fg")}>
        <span className="sidebar-icon flex w-5 shrink-0 justify-center"><Filter size={15} /></span>
        <span className="sidebar-label min-w-0 flex-1 truncate">{v.name}</span>
      </Link>
      <span className="absolute right-1 top-[3px] opacity-0 focus-within:opacity-100 group-hover/view:opacity-100 max-md:opacity-100">
        <Popover width={150} trigger={({ toggle }) => <button className="icon-btn h-6 w-6" aria-label={`Options for ${v.name}`} onClick={toggle}><MoreHorizontal size={14} /></button>}>
          {(close) => <>
            <MenuItem onClick={() => { close(); setName(v.name); }}>Rename</MenuItem>
            <MenuItem danger onClick={() => { close(); run(() => deleteView(v.id), "View removed"); }}>Remove</MenuItem>
          </>}
        </Popover>
      </span>
    </div>
  );
}

function NavLink({ href, icon, children, badge = 0, exact }: { href: string; icon: ReactNode; children: ReactNode; badge?: number; exact?: boolean }) {
  const pathname = usePathname();
  const rail = useRail();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
  const label = typeof children === "string" ? children : undefined;
  if (rail) {
    return (
      <Link href={href} data-active={active || undefined} title={label} aria-label={label}
        className={cx("sidebar-item relative mx-auto flex h-9 w-10 items-center justify-center rounded-[var(--radius-sm)] text-muted transition-colors duration-[var(--dur-fast)] hover:bg-hover hover:text-fg", active && "bg-active text-fg")}>
        <span className="sidebar-icon flex justify-center">{icon}</span>
        <Badge n={badge} rail />
      </Link>
    );
  }
  return (
    <Link href={href} data-active={active || undefined} className={cx("sidebar-item flex h-[30px] items-center gap-2 rounded-[var(--radius-sm)] px-2 text-muted transition-colors duration-[var(--dur-fast)] hover:bg-hover hover:text-fg", active && "bg-active font-medium text-fg")}>
      <span className="sidebar-icon flex w-5 shrink-0 justify-center">{icon}</span>
      <span className="sidebar-label min-w-0 flex-1 truncate">{children}</span>
      <Badge n={badge} rail={false} />
    </Link>
  );
}

function NavButton({ icon, children, onClick, right }: { icon: ReactNode; children: ReactNode; onClick: () => void; right?: ReactNode }) {
  const rail = useRail();
  if (rail) {
    return (
      <button data-keytip="search" onClick={onClick} title={typeof children === "string" ? `${children} (Ctrl K)` : undefined}
        className="sidebar-item mx-auto flex h-9 w-10 items-center justify-center rounded-[var(--radius-sm)] text-muted hover:bg-hover hover:text-fg">
        <span className="sidebar-icon flex justify-center">{icon}</span>
      </button>
    );
  }
  return (
    <button data-keytip="search" onClick={onClick} className="sidebar-item flex h-[30px] items-center gap-2 rounded-[var(--radius-sm)] px-2 text-muted hover:bg-hover hover:text-fg">
      <span className="sidebar-icon flex w-5 justify-center">{icon}</span>
      <span className="sidebar-label flex-1 text-left">{children}</span>
      {right}
    </button>
  );
}

function NewNoteButton() {
  const router = useRouter();
  const { run } = useAction();
  return <button className="icon-btn h-5 w-5" title="New note" onClick={async () => { const id = await run(() => createNote({})); if (id) router.push(`/p/${id}`); }}><Plus size={14} /></button>;
}

function NewPageButton({ visibility, parentId }: { visibility: "workspace" | "private"; parentId?: string }) {
  const router = useRouter();
  const { run } = useAction();
  return (
    <Popover align="end" trigger={({ toggle }) => <button className="icon-btn h-5 w-5" title="New page" onClick={toggle}><Plus size={14} /></button>}>
      {(close) => (
        <>
          <MenuItem icon={<FileText size={14} />} onClick={async () => { close(); const id = await run(() => createPage({ parentId, visibility })); if (id) router.push(`/p/${id}`); }}>Page</MenuItem>
          <MenuItem icon={<Database size={14} />} onClick={async () => { close(); const id = await run(() => createPage({ parentId, visibility, kind: "database", title: "Untitled database" })); if (id) router.push(`/p/${id}`); }}>Database</MenuItem>
          <MenuItem icon={<LayoutTemplate size={14} />} onClick={() => { close(); router.push(`/templates${parentId ? `?parent=${parentId}` : ""}`); }}>From template…</MenuItem>
        </>
      )}
    </Popover>
  );
}

const DRAG_MIME = "application/x-folio-page";

function TreeItem({ page, childMap, depth }: { page: TreePage; childMap: Map<string | null, TreePage[]>; depth: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const rail = useRail();
  const { run } = useAction();
  const kids = childMap.get(page.id) ?? [];
  const active = pathname === `/p/${page.id}`;
  const storageKey = `folio-open-${page.id}`;
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState<"before" | "inside" | null>(null);
  useEffect(() => { try { setOpen(localStorage.getItem(storageKey) === "1"); } catch {} }, [storageKey]);
  const setOpenPersist = (v: boolean) => { setOpen(v); try { localStorage.setItem(storageKey, v ? "1" : "0"); } catch {} };

  if (rail) {
    // top-level pages only, as their icon; sub-pages are reached from the page itself
    return (
      <Link href={`/p/${page.id}`} title={page.title || "Untitled"} aria-label={page.title || "Untitled"}
        className={cx("sidebar-item mx-auto flex h-9 w-10 items-center justify-center rounded-[var(--radius-sm)] text-[16px] text-muted hover:bg-hover hover:text-fg", active && "bg-active text-fg")}>
        {page.icon || (page.kind === "database" ? <Database size={16} /> : <FileText size={16} />)}
      </Link>
    );
  }

  return (
    <div>
      <div
        draggable
        onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, page.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          setDrop(e.clientY - r.top < r.height * 0.3 ? "before" : page.kind === "database" ? "before" : "inside");
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={(e) => {
          const id = e.dataTransfer.getData(DRAG_MIME);
          const where = drop;
          setDrop(null);
          if (!id || id === page.id) return;
          e.preventDefault();
          if (where === "inside") { run(() => movePage(id, page.id)); setOpenPersist(true); }
          else run(() => movePage(id, page.parent_id, page.id));
        }}
        className={cx(
          "group/item relative flex h-[30px] items-center gap-1 rounded-md pr-1 text-muted hover:bg-hover",
          active && "bg-active font-medium text-fg",
          drop === "inside" && "bg-[rgba(35,131,226,0.15)]",
        )}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        {drop === "before" && <div className="absolute inset-x-1 -top-px h-0.5 rounded bg-accent" />}
        <button className="icon-btn h-5 w-5 shrink-0" title={open ? "Hide pages inside" : "Show pages inside"} onClick={() => setOpenPersist(!open)}>
          <ChevronRight size={13} className={cx("transition-transform", open && "rotate-90")} />
        </button>
        <Link href={`/p/${page.id}`} className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className="flex w-5 shrink-0 justify-center text-[15px]">{page.icon || (page.kind === "database" ? <Database size={15} /> : <FileText size={15} />)}</span>
          <span className="truncate">{page.title || "Untitled"}</span>
        </Link>
        <span className="flex items-center opacity-0 group-hover/item:opacity-100">
          <Popover align="end" trigger={({ toggle }) => <button title="More options" className="icon-btn h-5 w-5" onClick={toggle}><MoreHorizontal size={14} /></button>}>
            {(close) => (
              <>
                <MenuItem icon={<Star size={14} />} onClick={() => { close(); run(() => toggleFavorite("page", page.id)); }}>Add / remove favorite</MenuItem>
                <MenuItem icon={<Copy size={14} />} onClick={async () => { close(); const id = await run(() => duplicatePage(page.id)); if (id) router.push(`/p/${id}`); }}>Duplicate</MenuItem>
                <MenuItem icon={<Link2 size={14} />} onClick={() => { close(); navigator.clipboard?.writeText(`${location.origin}/p/${page.id}`); }}>Copy link</MenuItem>
                {!page.parent_id && (
                  <MenuItem icon={<Lock size={14} />} onClick={() => { close(); run(() => setPrivate(page.id, page.visibility !== "private")); }}>
                    {page.visibility === "private" ? "Move to Workspace" : "Move to Private"}
                  </MenuItem>
                )}
                {page.parent_id && <MenuItem icon={<ChevronsLeft size={14} />} onClick={() => { close(); run(() => movePage(page.id, null)); }}>Move to top level</MenuItem>}
                <div className="my-1 border-t border-line" />
                <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); run(() => trashPage(page.id)); if (active) router.push("/"); }}>Move to trash</MenuItem>
              </>
            )}
          </Popover>
          {page.kind !== "database" && <NewPageButton visibility={page.visibility} parentId={page.id} />}
        </span>
      </div>
      {open && (
        kids.length
          ? kids.map((k) => <TreeItem key={k.id} page={k} childMap={childMap} depth={depth + 1} />)
          : <div className="h-[26px] text-[13px] leading-[26px] text-faint" style={{ paddingLeft: 30 + depth * 14 }}>No pages inside</div>
      )}
    </div>
  );
}
