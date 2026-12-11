"use client";
// The undo bar, Ctrl+Z, and the "someone changed this since" question.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Redo2, Undo2, X } from "lucide-react";
import { Modal, useAction, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { undo } from "@/app/actions/history";
import type { Conflict, LastChange, Seen, UndoResult } from "@/lib/changes";
import { relative } from "@/lib/time";

const SHOW_MS = 10_000;

type Attempt = (call: (seen: Seen) => Promise<UndoResult>) => Promise<boolean>;
const Ctx = createContext<Attempt>(async () => false);
/** Runs an undo or restore; if somebody changed the same thing since, asks before overwriting. */
export const useUndoAttempt = () => useContext(Ctx);

export function UndoProvider({ last, children }: { last: LastChange | null; children: ReactNode }) {
  const { tz } = useSession();
  const { run, pending } = useAction();
  const toast = useToast();
  const [ask, setAsk] = useState<{ conflicts: Conflict[]; call: (seen: Seen) => Promise<UndoResult>; done: (ok: boolean) => void } | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [hover, setHover] = useState(false);
  const busy = useRef(false);

  const attempt = useCallback<Attempt>(async (call) => {
    if (busy.current) return false;
    busy.current = true;
    const r = await run(() => call({}));
    busy.current = false;
    if (!r) return false;
    if (r.ok) { if (r.failed.length) toast(`Couldn't put back ${r.failed.join(" · ")}`, "error"); return true; }
    return new Promise<boolean>((done) => setAsk({ conflicts: r.conflicts, call, done }));
  }, [run, toast]);

  async function overwrite() {
    if (!ask) return;
    const seen: Seen = Object.fromEntries(ask.conflicts.map((c) => [c.changeId, c.seen]));
    const r = await run(() => ask.call(seen));
    if (r && !r.ok) return setAsk({ ...ask, conflicts: r.conflicts }); // changed yet again while the question was open
    if (r?.ok && r.failed.length) toast(`Couldn't put back ${r.failed.join(" · ")}`, "error");
    ask.done(!!r);
    setAsk(null);
  }

  // Ctrl+Z, unless the person is typing (there it undoes the typing)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z" || e.defaultPrevented) return;
      const el = e.target as HTMLElement;
      if (el.isContentEditable || (el.matches?.("input, textarea, select") && !el.matches("[type=checkbox], [type=radio], [type=button]")) || document.querySelector(".modal-back")) return;
      e.preventDefault();
      attempt((seen) => undo(null, seen));
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [attempt]);

  // hide after ten seconds (from the change itself, so going to another page doesn't restart it)
  const group = last?.group ?? null;
  const first = useRef<{ group: string | null; left: number }>({ group: null, left: 0 });
  if (first.current.group !== group) first.current = { group, left: last?.label ? SHOW_MS - last.age : 0 };
  const left = first.current.left;
  useEffect(() => {
    if (!group || hover || hidden === group) return;
    const t = setTimeout(() => setHidden(group), Math.max(0, left));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, hover]);
  const show = !!last && left > 0 && hidden !== group;

  return (
    <Ctx.Provider value={attempt}>
      {children}
      {show && (
        <div role="status" className="undo-bar no-print" key={group} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
          <span className="min-w-0 flex-1 truncate">{last.undo && <span className="text-muted">Undone · </span>}{last.label}</span>
          <button className="undo-bar-btn" disabled={pending} onClick={() => attempt((seen) => undo(last.group, seen))}>
            {last.undo ? <><Redo2 size={14} />Redo</> : <><Undo2 size={14} />Undo</>}
          </button>
          <button className="icon-btn" title="Dismiss" aria-label="Dismiss" onClick={() => setHidden(group)}><X size={14} /></button>
          <span className="undo-bar-time" style={{ animationDuration: `${left}ms`, animationPlayState: hover ? "paused" : "running" }} />
        </div>
      )}
      <Modal open={!!ask} onClose={() => { ask?.done(false); setAsk(null); }} title="Changed since then" width={520}>
        {ask && (
          <div className="flex flex-col gap-4 p-5 text-sm">
            <p className="text-muted">{ask.conflicts.length === 1 ? "This was changed again after that. Which value should stay?" : `${ask.conflicts.length} of these were changed again after that. Which values should stay?`}</p>
            <div className="flex max-h-[40vh] flex-col gap-3 overflow-auto">
              {ask.conflicts.map((c) => (
                <div key={c.changeId} className="rounded-[var(--radius)] border border-line p-3">
                  <div className="mb-2 font-medium">{c.what}<span className="font-normal text-muted"> · {c.field}</span></div>
                  <div className="grid grid-cols-[92px_1fr] gap-x-3 gap-y-1.5">
                    <span className="text-muted">Now</span>
                    <span className="min-w-0 break-words">{c.now}{c.by && <span className="text-muted"> · {c.by}{c.at ? `, ${relative(c.at, tz)}` : ""}</span>}</span>
                    <span className="text-muted">Putting back</span>
                    <span className="min-w-0 break-words">{c.back}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn btn-outline" onClick={() => { ask.done(false); setAsk(null); }}>Keep it as it is now</button>
              <button className="btn btn-primary" disabled={pending} onClick={overwrite}>{ask.conflicts.length === 1 ? "Put the old value back" : "Put the old values back"}</button>
            </div>
          </div>
        )}
      </Modal>
    </Ctx.Provider>
  );
}
