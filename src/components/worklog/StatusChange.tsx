"use client";
// Status changes that follow the deadline rules: "Confirmation Sent/Pending" drops the deadline (done on the
// server), and moving a task with no deadline into a working status (In Progress, Checking…) asks for one.
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CalendarClock } from "lucide-react";
import { Modal, useAction } from "../ui";
import { useSession } from "../session";
import { bulkUpdate, updateTask } from "@/app/actions/work";
import { markDone, unmarkDone } from "@/lib/motion";
import { addDays, todayKey } from "@/lib/time";

type T = { id: string; title?: string; due_date: string | null };
type Ctx = (t: T, status: string) => Promise<boolean>;
const StatusCtx = createContext<Ctx | null>(null);
type Ask = (ids: string[], title: string | undefined, label: string) => void;
const AskCtx = createContext<Ask | null>(null);

export function StatusChangeProvider({ children }: { children: ReactNode }) {
  const { status, tz } = useSession();
  const { run, pending } = useAction();
  const [ask, setAsk] = useState<{ ids: string[]; title?: string; label: string } | null>(null);
  const [date, setDate] = useState("");

  const askFor = useCallback<Ask>((ids, title, label) => { setDate(addDays(todayKey(tz), 1)); setAsk({ ids, title, label }); }, [tz]);

  const change = useCallback<Ctx>(async (t, to) => {
    const def = status(to);
    if (def.kind === "done") markDone(t.id); else unmarkDone(t.id);
    const ok = await run(() => updateTask(t.id, { status: to }));
    if (!ok) { unmarkDone(t.id); return false; }
    if (def.asksDeadline && !t.due_date) askFor([t.id], t.title, def.label);
    return true;
  }, [run, status, askFor]);

  const close = () => setAsk(null);
  const save = async () => {
    if (!ask || !date) return;
    if (await run(() => bulkUpdate(ask.ids, { due_date: date }))) close();
  };

  return (
    <StatusCtx.Provider value={change}>
      <AskCtx.Provider value={askFor}>{children}</AskCtx.Provider>
      <Modal open={!!ask} onClose={close} width={420} title={<span className="flex items-center gap-2"><CalendarClock size={16} />Set a deadline</span>}>
        <form className="flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <p className="text-sm text-muted">
            {ask && ask.ids.length > 1 ? <><b className="text-fg">{ask.ids.length} tasks</b> are now <b className="text-fg">{ask.label}</b> and have no deadline. When should they be done?</> : <>{ask?.title ? <>“{ask.title}”</> : "The task"} is now <b className="text-fg">{ask?.label}</b> and has no deadline. When should it be done?</>}
          </p>
          <input autoFocus type="date" className="input h-10" min={todayKey(tz)} value={date} onChange={(e) => setDate(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {[["Today", 0], ["Tomorrow", 1], ["In 3 days", 3], ["In a week", 7]].map(([l, n]) => (
              <button type="button" key={l} className="btn h-7 border border-line text-sm" onClick={() => setDate(addDays(todayKey(tz), n as number))}>{l}</button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>Skip for now</button>
            <button className="btn btn-primary" disabled={!date || pending}>Set deadline</button>
          </div>
        </form>
      </Modal>
    </StatusCtx.Provider>
  );
}

/** askDeadline(ids, title, statusLabel): opens the deadline question for one or more tasks. */
export function useAskDeadline(): Ask {
  const c = useContext(AskCtx);
  if (!c) throw new Error("useAskDeadline outside StatusChangeProvider");
  return c;
}

/** changeStatus(task, statusId): updates the status and asks for a deadline when the rules say so. */
export function useStatusChange(): Ctx {
  const c = useContext(StatusCtx);
  if (!c) throw new Error("useStatusChange outside StatusChangeProvider");
  return c;
}
