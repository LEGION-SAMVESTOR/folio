"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { TaskCalendar } from "./TaskCalendar";
import { SaveView } from "./SaveView";
import { AlertCircle, CalendarDays, Check, CheckSquare, ChevronsRightLeft, Clock3, Columns3, Eye, ImageIcon, List, MessageSquareText, PanelRight } from "lucide-react";
import { AvatarStack, cx } from "../ui";
import { useSession } from "../session";
import type { TaskWithMeta } from "@/lib/types";
import { KIND_RANK, compareClients } from "@/lib/workcfg";
import { dayKey, dayLabel, minutesLabel, relative, shortDate, todayKey } from "@/lib/time";
import { justDone } from "@/lib/motion";
import { AgeChip, ClientChip, PriorityChip, StatusChip, TeamChip } from "./chips";
import { useStatusChange } from "./StatusChange";
import { RowFields } from "./TaskFieldValue";
import { BulkBar } from "./BulkBar";
import { TaskLink, useTaskPanel } from "./TaskPanel";

type Group = "client" | "status" | "team" | "due" | "none";
type View = "list" | "board" | "calendar";
const VIEWS: string[] = ["list", "board", "calendar"], GROUPS: string[] = ["client", "status", "team", "due", "none"];

export function canEditTask(t: Pick<TaskWithMeta, "created_by" | "assignees">, me: { id: string; is_admin: number }) {
  return !!me.is_admin || t.created_by === me.id || t.assignees.includes(me.id);
}

const clientOf = (t: TaskWithMeta) => ({ id: t.client_id, name: t.client_name, code: t.client_code, kind: t.client_kind, sort_order: t.client_sort });

/** Bulk edit: null = not selecting, otherwise the ticked task ids. */
type Select = { ids: Set<string>; toggle: (ids: string[], on?: boolean) => void };
const SelectCtx = createContext<Select | null>(null);

function Tick({ on, disabled }: { on: boolean; disabled?: boolean }) {
  return (
    <span className={cx("tick flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border", on ? "border-transparent bg-accent text-[var(--accent-fg)]" : "border-control bg-bg", disabled && "opacity-30")}>
      {on && <Check size={12} strokeWidth={3} />}
    </span>
  );
}

export function TaskViews({ tasks, storageKey, defaultView = "list", defaultGroup = "client", hideClient, filters }: {
  tasks: TaskWithMeta[]; storageKey: string; defaultView?: "list" | "board"; defaultGroup?: Group; hideClient?: boolean;
  /** Page filters, shown at the start of the toolbar row. */
  filters?: React.ReactNode;
}) {
  const [view, setView] = useState<View>(defaultView);
  const sp = useSearchParams();
  const spView = sp.get("view"), spGroup = sp.get("group");
  const [group, setGroup] = useState<Group>(defaultGroup);
  const { me, teamList } = useSession();
  const panel = useTaskPanel();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const select = useMemo<Select | null>(() => picked && {
    ids: picked,
    toggle: (ids, on) => setPicked((p) => { const n = new Set(p); for (const id of ids) if (on ?? !n.has(id)) n.add(id); else n.delete(id); return n; }),
  }, [picked]);
  const chosen = picked ? tasks.filter((t) => picked.has(t.id) && canEditTask(t, me)) : [];
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (VIEWS.includes(s.view)) setView(s.view);
      if (GROUPS.includes(s.group)) setGroup(s.group);
    } catch {}
    // a saved view brings its own layout, without changing the usual one
    if (spView && VIEWS.includes(spView)) setView(spView as View);
    if (spGroup && GROUPS.includes(spGroup)) setGroup(spGroup as Group);
  }, [storageKey, spView, spGroup]);
  const save = (v: { view?: string; group?: string }) => {
    try { localStorage.setItem(storageKey, JSON.stringify({ view, group, ...v })); } catch {}
  };

  return (
    <SelectCtx.Provider value={select}>
    <div className={cx("task-views @container", picked && "pb-24")}>
      <div className="no-print mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {filters}
        <div className="flex flex-wrap items-center gap-2 @3xl:ml-auto">
          {view === "list" && (
            <select className="input h-[30px] w-auto text-[13px]" aria-label="Group tasks by" title="Group tasks by" value={group} onChange={(e) => { setGroup(e.target.value as Group); save({ group: e.target.value }); }}>
              {!hideClient && <option value="client">By client</option>}
              <option value="status">By status</option>
              {teamList.length > 1 && <option value="team">By team</option>}
              <option value="due">By due date</option>
              <option value="none">No groups</option>
            </select>
          )}
          <div className="seg" role="group" aria-label="Layout">
            <button data-on={view === "list"} onClick={() => { setView("list"); save({ view: "list" }); }}><List size={14} />List</button>
            <button data-on={view === "board"} onClick={() => { setView("board"); save({ view: "board" }); }}><Columns3 size={14} />Board</button>
            <button data-on={view === "calendar"} onClick={() => { setPicked(null); setView("calendar"); save({ view: "calendar" }); }}><CalendarDays size={14} />Calendar</button>
          </div>
          <SaveView view={view} group={group} />
          {view !== "calendar" && <button className={cx("btn btn-outline text-[13px]", picked && "bg-active font-medium")} aria-pressed={!!picked} onClick={() => setPicked(picked ? null : new Set())} aria-label="Bulk edit" title="Tick several tasks and change them together"><CheckSquare size={14} /><span className="@max-2xl:hidden">Bulk edit</span></button>}
          {panel && <button className={cx("btn btn-outline text-[13px] max-lg:hidden", panel.enabled && "bg-active font-medium")} aria-label="Side panel" aria-pressed={panel.enabled} onClick={() => panel.setEnabled(!panel.enabled)} title={panel.enabled ? "Tasks open beside the list. Click to open them as a full page instead." : "Tasks open as a full page. Click to open them beside the list instead."}><PanelRight size={14} /><span className="@max-2xl:hidden">Side panel</span></button>}
        </div>
      </div>
      {view === "calendar" ? <TaskCalendar tasks={tasks} hideClient={hideClient} /> : view === "list" ? <TaskList tasks={tasks} group={hideClient && group === "client" ? "status" : group} hideClient={hideClient} /> : <TaskBoard tasks={tasks} hideClient={hideClient} storageKey={storageKey} />}
      {picked && <BulkBar tasks={chosen} onClear={() => setPicked(new Set())} onExit={() => setPicked(null)} />}
    </div>
    </SelectCtx.Provider>
  );
}

function dueBucket(t: TaskWithMeta, today: string, closed: boolean) {
  if (closed) return "Closed recently";
  if (!t.due_date) return "No due date";
  if (t.due_date < today) return "Overdue";
  if (t.due_date === today) return "Due today";
  return "Upcoming";
}
const DUE_ORDER = ["Overdue", "Due today", "Upcoming", "No due date", "Closed recently"];

function TaskList({ tasks, group, hideClient }: { tasks: TaskWithMeta[]; group: Group; hideClient?: boolean }) {
  const { me, tz, status, statuses, codeOrder, allTeams } = useSession();
  const select = useContext(SelectCtx);
  const today = todayKey(tz);
  const groups = useMemo(() => {
    const m = new Map<string, { label: React.ReactNode; tasks: TaskWithMeta[]; order: number | string }>();
    for (const t of tasks) {
      let key: string, label: React.ReactNode, order: number | string;
      const closed = status(t.status).kind !== "open";
      if (group === "client") {
        key = t.client_id;
        label = <ClientChip name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} />;
        order = t.client_id;
      } else if (group === "status") {
        key = t.status; label = <StatusChip status={t.status} />;
        order = KIND_RANK[status(t.status).kind] * 100 + statuses.findIndex((s) => s.id === t.status);
      } else if (group === "team") {
        key = t.team ?? "—";
        label = t.team ? <span className="font-semibold">{allTeams.find((x) => x.id === t.team)?.name ?? t.team}</span> : <span className="text-muted">No team</span>;
        order = t.team ? allTeams.findIndex((x) => x.id === t.team) : 99;
      } else if (group === "due") {
        key = dueBucket(t, today, closed); order = DUE_ORDER.indexOf(key);
        label = <span className={cx("font-semibold", key === "Overdue" && "text-danger")}>{key}</span>;
      } else { key = "all"; label = null; order = 0; }
      if (!m.has(key)) m.set(key, { label, tasks: [], order });
      m.get(key)!.tasks.push(t);
    }
    const list = [...m.values()];
    if (group === "client") {
      const byId = new Map(tasks.map((t) => [t.client_id, clientOf(t)]));
      list.sort((a, b) => compareClients(byId.get(a.order as string)!, byId.get(b.order as string)!, codeOrder));
    } else list.sort((a, b) => (a.order as number) - (b.order as number));
    // inside a group: open first, then done, then cancelled (no row moving needed)
    for (const g of list) g.tasks.sort((a, b) => KIND_RANK[status(a.status).kind] - KIND_RANK[status(b.status).kind]);
    return list;
  }, [tasks, group, today, status, statuses, codeOrder, allTeams]);

  if (!tasks.length) return <div className="empty"><CheckSquare size={22} /><div className="font-medium text-fg">No tasks to show</div><div className="text-sm">Anything not finished, plus what was finished today, appears here.</div></div>;
  return (
    <div className="flex flex-col gap-7">
      {groups.map((g, i) => (
        <section key={i}>
          {g.label && <div className="mb-2 flex items-center gap-2 px-1 text-sm">{g.label}<span className="text-xs tabular-nums text-faint">{g.tasks.length}</span>
            {select && <button className="btn ml-auto h-7 text-xs text-muted" onClick={() => { const ids = g.tasks.filter((t) => canEditTask(t, me)).map((t) => t.id); select.toggle(ids, !ids.every((id) => select.ids.has(id))); }}>Tick all</button>}
          </div>}
          <div className="panel overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
            {g.tasks.map((t, j) => <TaskRow key={t.id} t={t} first={j === 0} hideClient={hideClient || group === "client"} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

function DoneBox({ t, editable }: { t: TaskWithMeta; editable: boolean }) {
  const { status, statusesForTeam } = useSession();
  const changeStatus = useStatusChange();
  const kind = status(t.status).kind;
  const canReopen = statusesForTeam(t.team).some((s) => s.id === "in_progress");
  return (
    <button
      title={editable ? (kind === "done" ? "Done. Click to reopen" : "Mark as done") : "View only: you're not on this task"}
      disabled={!editable}
      onClick={() => changeStatus(t, kind === "done" ? (canReopen ? "in_progress" : statusesForTeam(t.team)[0].id) : "done")}
      className={cx(
        "group/tick flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--dur-fast)]",
        kind === "done" ? "border-[var(--success)] on-fill bg-[var(--success)] text-[var(--success-fg)]" : kind === "cancelled" ? "border-line bg-subtle" : "border-control",
        kind === "done" && justDone(t.id) && "tick-done",
        editable && kind !== "done" && "hover:border-[var(--success)] hover:bg-[color-mix(in_srgb,var(--success)_12%,transparent)]",
      )}
    >
      {(kind === "done" || editable) && <svg className={kind === "done" ? undefined : "text-[var(--success)] opacity-0 group-hover/tick:opacity-100"} width="10" height="10" viewBox="0 0 12 12"><path d="M2 6l3 3 5-6" stroke="currentColor" strokeWidth="2" fill="none" /></svg>}
    </button>
  );
}

/** The team only matters when more than one team is switched on. */
function TeamChipIfMany({ t }: { t: TaskWithMeta }) {
  const { teamList } = useSession();
  return teamList.length > 1 ? <TeamChip team={t.team} /> : null;
}

function TaskRow({ t, hideClient, first }: { t: TaskWithMeta; hideClient?: boolean; first?: boolean }) {
  const { me, userMap, tz, status, timeTracking, fields } = useSession();
  const select = useContext(SelectCtx);
  const panel = useTaskPanel();
  const editable = canEditTask(t, me);
  const today = todayKey(tz);
  const kind = status(t.status).kind;
  const overdue = t.due_date && t.due_date < today && kind === "open";
  const marks = (
    <>
      {t.images != null && <span className="flex items-center gap-1" title="Images"><ImageIcon size={12} />{t.images}</span>}
      {t.entry_count > 0 && <span className="flex items-center gap-1" title={t.last_entry_at ? `Last entry ${relative(t.last_entry_at, tz)}` : "Entries"}><MessageSquareText size={12} />{t.entry_count}</span>}
      {timeTracking && t.minutes > 0 && <span className="flex items-center gap-1"><Clock3 size={12} />{minutesLabel(t.minutes)}</span>}
      {!editable && <span className="flex items-center" title="View only"><Eye size={12} /></span>}
    </>
  );
  return (
    <div className={cx("task-row group flex min-h-[var(--row-h)] items-center gap-3 px-3 py-[calc(7px*var(--space))] transition-colors duration-[var(--dur-fast)] hover:bg-hover", select?.ids.has(t.id) && "bg-accent-soft", panel?.current === t.id && "bg-active", !first && "border-t border-line", kind !== "open" && "opacity-70")}>
      {select ? <button disabled={!editable} aria-label={`Select ${t.title}`} aria-pressed={select.ids.has(t.id)} title={editable ? "" : "View only"} onClick={() => select.toggle([t.id])}><Tick on={select.ids.has(t.id)} disabled={!editable} /></button> : <DoneBox t={t} editable={editable} />}
      {!hideClient && t.client_kind !== "personal" && <ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} className="w-[64px] justify-center @max-xl:hidden" />}
      <TaskLink id={t.id} className="flex min-w-0 flex-1 items-center gap-4" onClick={(e) => { if (select) { e.preventDefault(); if (editable) select.toggle([t.id]); } }}>
        <div className="min-w-0 flex-[3]">
          <div className="flex min-w-0 items-center gap-2">
            <span className={cx("min-w-0 font-medium @xl:truncate @max-xl:line-clamp-2", kind === "done" && "text-muted line-through decoration-[var(--fg-faint)]", kind === "cancelled" && "text-muted line-through")}>{t.title}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs text-faint @max-xl:hidden">{marks}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted @4xl:hidden">
            <span className="flex items-center gap-1.5 @xl:hidden">
              {!hideClient && t.client_kind !== "personal" && <ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} />}
              <StatusChip status={t.status} /><AgeChip task={t} /><span className="flex items-center gap-2 text-faint">{marks}</span>
            </span>
            {t.pending && <span className="min-w-0 max-w-[46ch] truncate @max-xl:w-full">{t.pending}</span>}
          </div>
        </div>
        <div className="min-w-0 flex-[2] truncate text-[13px] text-muted @max-4xl:hidden" title={t.pending || undefined}>{t.pending}</div>
      </TaskLink>
      <RowFields fields={fields} values={t.fields} />
      <TeamChipIfMany t={t} />
      {t.priority !== "medium" && <PriorityChip priority={t.priority} className="@max-2xl:hidden" />}
      <span className="w-[44px] shrink-0 text-right @max-xl:hidden"><AgeChip task={t} /></span>
      <span className="flex w-[136px] shrink-0 @max-xl:hidden"><StatusChip status={t.status} className="min-w-0" /></span>
      <span className={cx("shrink-0 text-xs tabular-nums @xl:w-[72px]", overdue ? "font-medium text-danger" : "text-muted")}>
        {kind !== "open" && t.done_date ? <span title="Done date">✓ {shortDate(t.done_date)}</span>
          : t.due_date ? (overdue ? <span className="inline-flex items-center gap-1"><AlertCircle size={12} />{shortDate(t.due_date)}</span> : dayLabel(t.due_date, tz, false).replace(/ \d{4}$/, "")) : ""}
      </span>
      <span className="flex shrink-0 justify-end @xl:w-12"><AvatarStack users={t.assignees.map((a) => userMap.get(a))} size={20} max={3} /></span>
    </div>
  );
}

function TaskBoard({ tasks, hideClient, storageKey }: { tasks: TaskWithMeta[]; hideClient?: boolean; storageKey: string }) {
  const { me, userMap, tz, statuses, status } = useSession();
  const changeStatus = useStatusChange();
  const select = useContext(SelectCtx);
  const panel = useTaskPanel();
  const [over, setOver] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  // columns the person folded (true) or opened (false) by hand; the rest fold themselves when empty
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const foldKey = `${storageKey}-folded`;
  useEffect(() => { try { setFolded(JSON.parse(localStorage.getItem(foldKey) || "{}")); } catch {} }, [foldKey]);
  const fold = (id: string, v: boolean) => {
    const n = { ...folded, [id]: v };
    setFolded(n);
    try { localStorage.setItem(foldKey, JSON.stringify(n)); } catch {}
  };
  const statusOf = (t: TaskWithMeta) => optimistic[t.id] ?? t.status;
  // columns: statuses the shown tasks' teams use, in configured order (hidden ones only if non-empty)
  const teams = new Set(tasks.map((t) => t.team ?? "*"));
  const cols = statuses.filter((s) => s.teams.some((x) => teams.has(x)) && (!s.hidden || tasks.some((t) => statusOf(t) === s.id)));
  const drop = async (e: React.DragEvent, to: string) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/task");
    const t = tasks.find((x) => x.id === id);
    if (!t || statusOf(t) === to) return;
    setOptimistic((o) => ({ ...o, [id]: to }));
    await changeStatus(t, to);
    setOptimistic((o) => { const n = { ...o }; delete n[id]; return n; });
  };
  return (
    <div className="task-board -mx-2 flex snap-x gap-2.5 overflow-x-auto px-2 pb-4">
      {cols.map((s) => {
        const col = tasks.filter((t) => statusOf(t) === s.id);
        const dnd = {
          onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(s.id); },
          onDragLeave: () => setOver(null),
          onDrop: (e: React.DragEvent) => drop(e, s.id),
        };
        if (!col.length ? folded[s.id] !== false : folded[s.id]) {
          return (
            <button key={s.id} {...dnd} onClick={() => fold(s.id, false)} title={`${s.label}: ${col.length || "no"} ${col.length === 1 ? "task" : "tasks"}. Click to open, or drop a task here.`}
              className={cx("flex min-h-[180px] w-10 shrink-0 flex-col items-center gap-2 rounded-[var(--radius-lg)] border border-line py-3 text-xs transition-colors duration-[var(--dur-fast)]", over === s.id ? "bg-active ring-2 ring-[var(--accent)]" : "hover:bg-hover")}>
              <span className="tabular-nums text-muted">{col.length}</span>
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              <span className="font-medium text-muted [writing-mode:vertical-rl]">{s.label}</span>
            </button>
          );
        }
        return (
          <div key={s.id} {...dnd}
            className={cx("group/col flex w-[276px] shrink-0 snap-start flex-col rounded-[var(--radius-lg)] transition-colors duration-[var(--dur-fast)] max-md:w-[78vw] md:max-h-[calc(100dvh-210px)] md:min-h-[240px]", over === s.id ? "bg-active" : "bg-subtle")}
          >
            <div className="flex items-center gap-2 px-3 pb-1.5 pt-2.5 text-sm">
              <StatusChip status={s.id} /><span className="text-xs tabular-nums text-faint">{col.length}</span>
              <button className="icon-btn ml-auto opacity-0 focus-visible:opacity-100 group-hover/col:opacity-100" title="Fold this column" onClick={() => fold(s.id, true)}><ChevronsRightLeft size={14} /></button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-1">
              {!col.length && <button className="rounded-[var(--radius)] border border-dashed border-line px-2 py-4 text-center text-xs text-faint" onClick={() => fold(s.id, true)}>Nothing here</button>}
              {col.map((t) => {
                const editable = canEditTask(t, me);
                const overdue = t.due_date && t.due_date < todayKey(tz) && status(t.status).kind === "open";
                const on = !!select?.ids.has(t.id);
                return (
                  <TaskLink key={t.id} id={t.id} draggable={editable && !select}
                    onDragStart={(e) => e.dataTransfer.setData("text/task", t.id)}
                    onClick={(e) => { if (select) { e.preventDefault(); if (editable) select.toggle([t.id]); } }}
                    className={cx("card block shrink-0 rounded-[var(--radius)] p-3 shadow-[var(--shadow-sm)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-px", (on || panel?.current === t.id) && "ring-2 ring-[var(--accent)]", status(statusOf(t)).kind === "done" && justDone(t.id) && "card-done")}>
                    <div className="mb-1.5 flex items-center gap-1.5">
                      {select && <Tick on={on} disabled={!editable} />}
                      {!hideClient && t.client_kind !== "personal" && <ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} />}
                      <TeamChipIfMany t={t} />
                      <AgeChip task={t} className="ml-auto" />
                    </div>
                    <div className="text-[14px] font-medium leading-snug">{t.title}</div>
                    {t.pending && <div className="mt-1 line-clamp-2 text-xs text-muted">{t.pending}</div>}
                    <div className="mt-2.5 flex items-center gap-2 text-xs text-faint">
                      {t.priority !== "medium" && <PriorityChip priority={t.priority} />}
                      {t.images != null && <span className="flex items-center gap-0.5"><ImageIcon size={11} />{t.images}</span>}
                      {t.due_date && <span className={overdue ? "text-danger" : ""}>{shortDate(t.due_date)}</span>}
                      {t.entry_count > 0 && <span className="flex items-center gap-0.5"><MessageSquareText size={11} />{t.entry_count}</span>}
                      {!editable && <Eye size={12} />}
                      <span className="ml-auto"><AvatarStack users={t.assignees.map((a) => userMap.get(a))} size={18} max={3} /></span>
                    </div>
                  </TaskLink>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export { dayKey };
