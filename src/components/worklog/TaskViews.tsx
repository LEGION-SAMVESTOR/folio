"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Columns3, Eye, ImageIcon, List, MessageSquareText, Clock3 } from "lucide-react";
import { AvatarStack, cx, useAction } from "../ui";
import { useSession } from "../session";
import type { TaskWithMeta } from "@/lib/types";
import { KIND_RANK, compareClients, TEAMS } from "@/lib/workcfg";
import { dayKey, dayLabel, minutesLabel, relative, shortDate, todayKey } from "@/lib/time";
import { updateTask } from "@/app/actions/work";
import { ClientChip, PriorityChip, StatusChip, TeamChip } from "./chips";
import { useStatusChange } from "./StatusChange";

type Group = "client" | "status" | "team" | "due" | "none";

export function canEditTask(t: Pick<TaskWithMeta, "created_by" | "assignees">, me: { id: string; is_admin: number }) {
  return !!me.is_admin || t.created_by === me.id || t.assignees.includes(me.id);
}

const clientOf = (t: TaskWithMeta) => ({ id: t.client_id, name: t.client_name, code: t.client_code, kind: t.client_kind, sort_order: t.client_sort });

export function TaskViews({ tasks, storageKey, defaultView = "list", defaultGroup = "client", hideClient }: {
  tasks: TaskWithMeta[]; storageKey: string; defaultView?: "list" | "board"; defaultGroup?: Group; hideClient?: boolean;
}) {
  const [view, setView] = useState<"list" | "board">(defaultView);
  const [group, setGroup] = useState<Group>(defaultGroup);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (s.view) setView(s.view);
      if (s.group) setGroup(s.group);
    } catch {}
  }, [storageKey]);
  const save = (v: { view?: string; group?: string }) => {
    try { localStorage.setItem(storageKey, JSON.stringify({ view, group, ...v })); } catch {}
  };
  const seg = (on: boolean) => cx("btn h-7 px-2.5 text-[13px]", on ? "bg-[var(--bg-card)] shadow-sm text-fg" : "text-muted hover:bg-transparent hover:text-fg");

  return (
    <div className="task-views">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-[var(--radius)] bg-subtle p-0.5">
          <button className={seg(view === "list")} onClick={() => { setView("list"); save({ view: "list" }); }}><List size={14} />List</button>
          <button className={seg(view === "board")} onClick={() => { setView("board"); save({ view: "board" }); }}><Columns3 size={14} />Board</button>
        </div>
        {view === "list" && (
          <label className="ml-auto flex items-center gap-2 text-[13px] text-muted">
            Group by
            <select className="input h-7 w-auto py-0" value={group} onChange={(e) => { setGroup(e.target.value as Group); save({ group: e.target.value }); }}>
              {!hideClient && <option value="client">Client</option>}
              <option value="status">Status</option>
              <option value="team">Team</option>
              <option value="due">Due date</option>
              <option value="none">Nothing</option>
            </select>
          </label>
        )}
      </div>
      {view === "list" ? <TaskList tasks={tasks} group={hideClient && group === "client" ? "status" : group} hideClient={hideClient} /> : <TaskBoard tasks={tasks} hideClient={hideClient} />}
    </div>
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
  const { tz, status, statuses, codeOrder } = useSession();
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
        label = t.team ? <span className="font-semibold">{TEAMS.find((x) => x.id === t.team)?.name ?? t.team}</span> : <span className="text-muted">No team</span>;
        order = t.team ? TEAMS.findIndex((x) => x.id === t.team) : 99;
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
  }, [tasks, group, today, status, statuses, codeOrder]);

  if (!tasks.length) return <div className="rounded-[var(--radius-lg)] border border-dashed border-line py-14 text-center text-muted">No tasks here yet.</div>;
  return (
    <div className="flex flex-col gap-7">
      {groups.map((g, i) => (
        <section key={i}>
          {g.label && <div className="mb-2 flex items-center gap-2 px-1 text-sm">{g.label}<span className="text-xs tabular-nums text-faint">{g.tasks.length}</span></div>}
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
      title={editable ? (kind === "done" ? "Reopen" : "Mark done") : "View only"}
      disabled={!editable}
      onClick={() => changeStatus(t, kind === "done" ? (canReopen ? "in_progress" : statusesForTeam(t.team)[0].id) : "done")}
      className={cx(
        "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--dur-fast)]",
        kind === "done" ? "border-[var(--success)] bg-[var(--success)] text-white" : kind === "cancelled" ? "border-line bg-subtle" : "border-line-strong",
        editable && kind !== "done" && "hover:border-[var(--success)] hover:bg-[color-mix(in_srgb,var(--success)_12%,transparent)]",
      )}
    >
      {kind === "done" && <svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 6l3 3 5-6" stroke="currentColor" strokeWidth="2" fill="none" /></svg>}
    </button>
  );
}

function TaskRow({ t, hideClient, first }: { t: TaskWithMeta; hideClient?: boolean; first?: boolean }) {
  const { me, userMap, tz, status, timeTracking } = useSession();
  const editable = canEditTask(t, me);
  const today = todayKey(tz);
  const kind = status(t.status).kind;
  const overdue = t.due_date && t.due_date < today && kind === "open";
  return (
    <div className={cx("task-row group flex min-h-[var(--row-h)] items-center gap-3 px-3 py-2 transition-colors duration-[var(--dur-fast)] hover:bg-hover", !first && "border-t border-line", kind !== "open" && "opacity-70")}>
      <DoneBox t={t} editable={editable} />
      {!hideClient && t.client_kind !== "personal" && <ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} className="w-[64px] justify-center max-sm:hidden" />}
      <Link href={`/tasks/${t.id}`} className="min-w-0 flex-1">
        <div className={cx("truncate font-medium", kind === "done" && "text-muted line-through decoration-[var(--fg-faint)]", kind === "cancelled" && "text-muted line-through")}>{t.title}</div>
        <div className="mt-0.5 flex items-center gap-2 text-xs text-faint">
          {t.pending && <span className="max-w-[46ch] truncate text-muted">{t.pending}</span>}
          {t.images != null && <span className="flex items-center gap-1"><ImageIcon size={12} />{t.images}</span>}
          {t.entry_count > 0 && <span className="flex items-center gap-1"><MessageSquareText size={12} />{t.entry_count}</span>}
          {timeTracking && t.minutes > 0 && <span className="flex items-center gap-1"><Clock3 size={12} />{minutesLabel(t.minutes)}</span>}
          {!t.pending && t.last_entry_at && <span>updated {relative(t.last_entry_at, tz)}</span>}
          {!editable && <span className="flex items-center gap-1"><Eye size={12} />view only</span>}
        </div>
      </Link>
      <TeamChip team={t.team} />
      <StatusChip status={t.status} className="max-sm:hidden" />
      {t.priority !== "medium" && <PriorityChip priority={t.priority} className="max-md:hidden" />}
      <span className={cx("w-[76px] shrink-0 text-right text-xs tabular-nums", overdue ? "font-medium text-danger" : "text-muted")}>
        {kind !== "open" && t.done_date ? <span title="Done date">✓ {shortDate(t.done_date)}</span>
          : t.due_date ? (overdue ? <span className="inline-flex items-center gap-1"><AlertCircle size={12} />{shortDate(t.due_date)}</span> : dayLabel(t.due_date, tz, false).replace(/ \d{4}$/, "")) : ""}
      </span>
      <span className="w-14 shrink-0 text-right"><AvatarStack users={t.assignees.map((a) => userMap.get(a))} size={20} max={3} /></span>
    </div>
  );
}

function TaskBoard({ tasks, hideClient }: { tasks: TaskWithMeta[]; hideClient?: boolean }) {
  const { me, userMap, tz, statuses, status } = useSession();
  const changeStatus = useStatusChange();
  const [over, setOver] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});
  const statusOf = (t: TaskWithMeta) => optimistic[t.id] ?? t.status;
  // columns: statuses the shown tasks' teams use, in configured order (hidden ones only if non-empty)
  const teams = new Set(tasks.map((t) => t.team ?? "*"));
  const cols = statuses.filter((s) => s.teams.some((x) => teams.has(x)) && (!s.hidden || tasks.some((t) => statusOf(t) === s.id)));
  return (
    <div className="-mx-2 flex gap-3 overflow-x-auto px-2 pb-4">
      {cols.map((s) => {
        const col = tasks.filter((t) => statusOf(t) === s.id);
        return (
          <div key={s.id}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
            onDragLeave={() => setOver(null)}
            onDrop={async (e) => {
              setOver(null);
              const id = e.dataTransfer.getData("text/task");
              const t = tasks.find((x) => x.id === id);
              if (!t || statusOf(t) === s.id) return;
              setOptimistic((o) => ({ ...o, [id]: s.id }));
              await changeStatus(t, s.id);
              setOptimistic((o) => { const n = { ...o }; delete n[id]; return n; });
            }}
            className={cx("flex w-[264px] shrink-0 flex-col gap-2 rounded-[var(--radius-lg)] p-2 transition-colors duration-[var(--dur-fast)]", over === s.id ? "bg-active" : "bg-subtle")}
          >
            <div className="flex items-center gap-2 px-1 pb-1 text-sm"><StatusChip status={s.id} /><span className="text-xs tabular-nums text-faint">{col.length}</span></div>
            {col.map((t) => {
              const editable = canEditTask(t, me);
              const overdue = t.due_date && t.due_date < todayKey(tz) && status(t.status).kind === "open";
              return (
                <Link key={t.id} href={`/tasks/${t.id}`} draggable={editable}
                  onDragStart={(e) => e.dataTransfer.setData("text/task", t.id)}
                  className="card block rounded-[var(--radius)] p-3 shadow-[var(--shadow-sm)] transition-transform duration-[var(--dur-fast)] hover:-translate-y-px">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    {!hideClient && t.client_kind !== "personal" && <ClientChip short name={t.client_name} color={t.client_color} code={t.client_code} kind={t.client_kind} />}
                    <TeamChip team={t.team} />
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
                </Link>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export { dayKey };
