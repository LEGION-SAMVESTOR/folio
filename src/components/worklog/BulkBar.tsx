"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock, CircleDot, Users, X } from "lucide-react";
import { Avatar, Popover, SelectList, cx, useAction, useToast } from "../ui";
import { useSession } from "../session";
import { bulkUpdate } from "@/app/actions/work";
import type { BulkPatch, TaskWithMeta } from "@/lib/types";
import { addDays, todayKey } from "@/lib/time";
import { StatusChip } from "./chips";
import { useAskDeadline } from "./StatusChange";

/** Bar shown at the bottom while tasks are ticked: change their status, people or deadline together. */
export function BulkBar({ tasks, onClear, onExit }: { tasks: TaskWithMeta[]; onClear: () => void; onExit: () => void }) {
  const { users, me, status, statusesForTeam, tz } = useSession();
  const { run, pending } = useAction();
  const toast = useToast();
  const askDeadline = useAskDeadline();
  const [mode, setMode] = useState<"add" | "remove">("add");
  const n = tasks.length;
  const ids = tasks.map((t) => t.id);
  // only statuses every ticked task's team can use
  const options = tasks.reduce<ReturnType<typeof statusesForTeam> | null>((acc, t) => {
    const l = statusesForTeam(t.team);
    return acc ? acc.filter((s) => l.some((x) => x.id === s.id)) : l;
  }, null) ?? [];
  const manageable = tasks.filter((t) => me.is_admin || t.created_by === me.id);
  const people = users.filter((u) => mode === "add" ? u.active : tasks.some((t) => t.assignees.includes(u.id)));

  async function apply(patch: BulkPatch, what: string) {
    const r = await run(() => bulkUpdate(ids, patch));
    if (!r) return;
    if (r.done) toast(`${r.done} ${r.done === 1 ? "task" : "tasks"}: ${what}`);
    if (r.failed.length) toast(`${r.failed.length} not changed: ${r.failed[0]}`, "error");
    if (patch.status && status(patch.status).asksDeadline) {
      const missing = tasks.filter((t) => !t.due_date);
      if (missing.length) askDeadline(missing.map((t) => t.id), missing.length === 1 ? missing[0].title : undefined, status(patch.status).label);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-[calc(var(--mobile-bar,0px)+16px)] z-[800] flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-[var(--radius-lg)] bg-elevated p-2" style={{ boxShadow: "var(--shadow)" }} role="toolbar" aria-label="Change selected tasks">
        <span className="px-2 text-sm font-semibold tabular-nums">{n ? `${n} selected` : "Tick the tasks to change"}</span>
        {n > 0 && <>
          <Popover trigger={({ toggle }) => <button className="btn h-9" disabled={pending} onClick={toggle}><CircleDot size={15} />Status</button>}>
            {(close) => options.map((s) => <button key={s.id} className="menu-item" onClick={() => { close(); apply({ status: s.id }, s.label); }}><StatusChip status={s.id} /></button>)}
          </Popover>
          <Popover width={260} disabled={!manageable.length} trigger={({ toggle }) => (
            <button className="btn h-9" disabled={pending || !manageable.length} title={manageable.length ? "" : "Only a task's creator or an admin can change who it's assigned to"} onClick={toggle}><Users size={15} />Assignees</button>
          )}>
            {(close) => (
              <>
                <div className="mb-1 flex gap-1 p-1">
                  {(["add", "remove"] as const).map((m) => <button key={m} className={cx("btn flex-1 justify-center capitalize", mode === m && "bg-active font-medium")} onClick={() => setMode(m)}>{m}</button>)}
                </div>
                <SelectList items={people.map((u) => ({ id: u.id, label: u.name, u }))} value={null}
                  render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
                  onPick={(id) => { close(); apply(mode === "add" ? { addAssignee: id } : { removeAssignee: id }, `${mode === "add" ? "added" : "removed"} ${users.find((u) => u.id === id)?.name}`); }} />
              </>
            )}
          </Popover>
          <Popover width={220} trigger={({ toggle }) => <button className="btn h-9" disabled={pending} onClick={toggle}><CalendarClock size={15} />Deadline</button>}>
            {(close) => (
              <div className="flex flex-col gap-1 p-1">
                {([["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["In a week", 7]] as const).map(([l, d]) => (
                  <button key={l} className="menu-item" onClick={() => { close(); apply({ due_date: addDays(todayKey(tz), d) }, `deadline ${l.toLowerCase()}`); }}>{l}</button>
                ))}
                <form className="flex gap-1 px-1 py-1" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("d") as string; if (v) { close(); apply({ due_date: v }, "deadline set"); } }}>
                  <input type="date" name="d" className="input h-8" aria-label="Pick a date" /><button className="btn btn-outline h-8">Set</button>
                </form>
                <button className="menu-item text-danger" onClick={() => { close(); apply({ due_date: null }, "deadline removed"); }}>Remove deadline</button>
              </div>
            )}
          </Popover>
          <button className="btn h-9 text-muted" onClick={onClear}>Untick all</button>
        </>}
        <button className="btn h-9" onClick={onExit}><X size={15} />Done</button>
      </div>
    </div>,
    document.body,
  );
}
