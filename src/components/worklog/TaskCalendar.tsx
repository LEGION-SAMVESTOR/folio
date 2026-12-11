"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cx, Popover, useAction } from "../ui";
import { useSession } from "../session";
import { updateTask } from "@/app/actions/work";
import type { TaskWithMeta } from "@/lib/types";
import { addDays, addMonths, monthDays, monthLabel, todayKey, weekday } from "@/lib/time";
import { TaskLink, useTaskPanel } from "./TaskPanel";
import { canEditTask } from "./TaskViews";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FIT = 4;

/** Deadlines by month. Drag a task to another day to move its deadline, or into the tray to clear it. */
export function TaskCalendar({ tasks, hideClient }: { tasks: TaskWithMeta[]; hideClient?: boolean }) {
  const { me, tz, status } = useSession();
  const { run } = useAction();
  const today = todayKey(tz);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [over, setOver] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [moved, setMoved] = useState<Record<string, string | null>>({});
  useEffect(() => setMoved({}), [tasks]);

  const dueOf = (t: TaskWithMeta) => (t.id in moved ? moved[t.id] : t.due_date);
  // whole weeks, Monday first
  const cells = useMemo(() => {
    const days = monthDays(month);
    const lead = (weekday(days[0]) + 6) % 7;
    const start = addDays(days[0], -lead);
    return Array.from({ length: Math.ceil((lead + days.length) / 7) * 7 }, (_, i) => addDays(start, i));
  }, [month]);
  const byDay = new Map<string, TaskWithMeta[]>();
  const none: TaskWithMeta[] = [];
  for (const t of tasks) {
    const d = dueOf(t);
    if (d) byDay.set(d, [...(byDay.get(d) ?? []), t]);
    else if (status(t.status).kind === "open") none.push(t);
  }
  const drop = async (e: React.DragEvent, day: string | null) => {
    e.preventDefault();
    setOver(null); setDrag(null);
    const t = tasks.find((x) => x.id === e.dataTransfer.getData("text/task"));
    if (!t || dueOf(t) === day) return;
    setMoved((m) => ({ ...m, [t.id]: day }));
    const r = await run(() => updateTask(t.id, { due_date: day }));
    if (r === undefined) setMoved((m) => { const n = { ...m }; delete n[t.id]; return n; });
  };
  const zone = (key: string, day: string | null) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (over !== key) setOver(key); },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); },
    onDrop: (e: React.DragEvent) => drop(e, day),
  });
  const chip = (t: TaskWithMeta) => {
    const s = status(t.status), editable = canEditTask(t, me), due = dueOf(t);
    const late = s.kind === "open" && !!due && due < today;
    return <CalChip key={t.id} t={t} hideClient={hideClient} color={s.color} done={s.kind !== "open"} late={late} editable={editable} onDrag={setDrag} label={s.label} />;
  };
  const inMonth = cells.filter((d) => d.startsWith(month) && byDay.get(d)?.length);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="section-title mr-1 min-w-[150px]">{monthLabel(month)}</h2>
        <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={17} /></button>
        <button className="icon-btn" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={17} /></button>
        {month !== today.slice(0, 7) && <button className="btn btn-outline h-7 text-xs" onClick={() => setMonth(today.slice(0, 7))}>This month</button>}
        <span className="ml-auto text-xs text-muted max-lg:hidden">Drag a task to change its deadline</span>
      </div>

      {/* wide screens: the month */}
      <div className="@max-3xl:hidden">
        <div className="grid grid-cols-7 overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
          {WEEK.map((d) => <div key={d} className="border-b border-line px-2 py-1.5 text-xs font-medium text-muted">{d}</div>)}
          {cells.map((d, i) => {
            const list = byDay.get(d) ?? [];
            const out = !d.startsWith(month);
            return (
              <div key={d} {...zone(d, d)} className={cx("min-h-[112px] min-w-0 p-1.5 transition-colors duration-[var(--dur-fast)]", i % 7 && "border-l border-line", i >= 7 && "border-t border-line", out && "bg-subtle", over === d && "bg-active ring-2 ring-inset ring-[var(--accent)]")}>
                <div className={cx("mb-1 flex h-5 items-center px-0.5 text-xs tabular-nums", out ? "text-faint" : "text-muted")}>
                  <span className={cx(d === today && "flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 font-semibold text-[var(--accent-fg)]")}>{Number(d.slice(8))}</span>
                </div>
                <div className="flex flex-col gap-1">
                  {list.slice(0, list.length > FIT ? FIT - 1 : FIT).map(chip)}
                  {list.length > FIT && (
                    <Popover width={250} trigger={({ toggle }) => <button className="rounded px-1 text-left text-xs text-muted hover:text-fg hover:underline" onClick={toggle}>{list.length - FIT + 1} more</button>}>
                      <div className="flex flex-col gap-1 p-1">{list.map(chip)}</div>
                    </Popover>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {(none.length > 0 || drag) && (
          <div {...zone("none", null)} className={cx("mt-4 rounded-[var(--radius-lg)] border border-dashed border-line-strong p-3", over === "none" && "bg-active")}>
            <div className="mb-2 text-xs font-medium text-muted">No deadline · {none.length}</div>
            <div className="grid max-h-[220px] grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-1 overflow-y-auto">{none.map(chip)}</div>
          </div>
        )}
      </div>

      {/* phones and narrow columns: the days that have something */}
      <div className="flex flex-col gap-4 @3xl:hidden">
        {!inMonth.length && <div className="empty">No deadlines in {monthLabel(month)}</div>}
        {inMonth.map((d) => (
          <section key={d}>
            <h3 className={cx("mb-1.5 text-sm font-medium", d === today && "text-accent")}>{WEEK[(weekday(d) + 6) % 7]} {Number(d.slice(8))}{d === today && " · Today"}</h3>
            <div className="flex flex-col gap-1">{byDay.get(d)!.map(chip)}</div>
          </section>
        ))}
        {none.length > 0 && <p className="text-xs text-muted">{none.length} {none.length === 1 ? "task has" : "tasks have"} no deadline. Open the list to see {none.length === 1 ? "it" : "them"}.</p>}
      </div>
    </div>
  );
}

function CalChip({ t, hideClient, color, done, late, editable, onDrag, label }: { t: TaskWithMeta; hideClient?: boolean; color: string; done: boolean; late: boolean; editable: boolean; onDrag: (id: string | null) => void; label: string }) {
  const panel = useTaskPanel();
  return (
    <TaskLink id={t.id} draggable={editable} title={`${t.title}\n${t.client_name} · ${label}${late ? " · overdue" : ""}${editable ? "" : " · view only"}`}
      onDragStart={(e) => { e.dataTransfer.setData("text/task", t.id); e.dataTransfer.effectAllowed = "move"; requestAnimationFrame(() => onDrag(t.id)); }} onDragEnd={() => onDrag(null)}
      className={cx("flex min-w-0 items-start gap-1.5 rounded-[var(--radius-sm)] border border-line bg-elevated px-1.5 py-[3px] text-xs leading-tight hover:border-line-strong", editable && "cursor-grab", panel?.current === t.id && "ring-2 ring-[var(--accent)]", done && "opacity-60")}>
      <span className="mt-[3px] h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
      <span className={cx("line-clamp-2 min-w-0 flex-1 break-words", late && "text-danger", done && "line-through")}>{!hideClient && t.client_code && <b className="mr-1 font-semibold">{t.client_code}</b>}{t.title}</span>
    </TaskLink>
  );
}
