"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, History, RotateCcw } from "lucide-react";
import { Avatar, cx, Modal, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { itemHistory, restoreValue } from "@/app/actions/history";
import { docSnapshots, restoreSnapshot } from "@/app/actions/pages";
import type { Entity, HistoryRow } from "@/lib/changes";
import type { FolioPartialBlock } from "@/components/editor/schema";
import { dateTime, dayKey, dayLabel, timeOfDay } from "@/lib/time";
import { useUndoAttempt } from "./Undo";

/** Who changed what on a task, page, notebook or client, with a way back. `text` adds the saved versions of the writing. */
export function HistoryDialog({ open, onClose, entity, id, text }: {
  open: boolean; onClose: () => void; entity: Entity; id: string;
  text?: { kind: "page" | "task"; canRestore: boolean; onRestore: (b: FolioPartialBlock[]) => void };
}) {
  const [tab, setTab] = useState<"changes" | "text">("changes");
  useEffect(() => { if (open) setTab("changes"); }, [open]);
  return (
    <Modal open={open} onClose={onClose} width={tab === "text" ? 860 : 620} title={
      <span className="flex flex-wrap items-center gap-3">
        History
        {text && (
          <span className="seg font-normal">
            <button data-on={tab === "changes"} onClick={() => setTab("changes")}>Changes</button>
            <button data-on={tab === "text"} onClick={() => setTab("text")}>Text versions</button>
          </span>
        )}
      </span>
    }>
      {tab === "changes" ? <Changes entity={entity} id={id} /> : <TextVersions {...text!} id={id} />}
    </Modal>
  );
}

function Changes({ entity, id }: { entity: Entity; id: string }) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const attempt = useUndoAttempt();
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const load = useCallback(async () => setRows((await run(() => itemHistory(entity, id))) ?? []), [entity, id, run]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <div className="p-5 text-sm text-muted">Loading…</div>;
  if (!rows.length) return (
    <div className="flex flex-col items-center gap-2 px-6 py-14 text-center text-sm text-muted">
      <History size={20} className="text-faint" />Nothing recorded yet. Changes made from now on are listed here.
    </div>
  );
  return (
    <ol className="max-h-[64vh] overflow-auto px-5 pb-5">
      {rows.map((r, i) => {
        const d = dayKey(r.at, tz);
        return (
          <li key={r.id}>
            {(i === 0 || dayKey(rows[i - 1].at, tz) !== d) && <div className="section-title pb-1 pt-4">{dayLabel(d, tz)}</div>}
            <div className="flex items-start gap-3 border-b border-line py-2.5 text-sm last:border-0">
              <Avatar user={userMap.get(r.user_id)} size={22} />
              <div className="min-w-0 flex-1">
                <div><span className="font-medium">{userMap.get(r.user_id)?.name ?? "Someone"}</span> <span className="text-muted">{r.sentence ? lower(r.sentence) : <>changed {r.label.toLowerCase()}</>}{r.undo ? " (put back)" : ""}</span></div>
                {!r.sentence && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words">
                    <span className="min-w-0 text-muted">{r.from}</span><ArrowRight size={12} className="shrink-0 text-faint" /><span className="min-w-0">{r.to}</span>
                  </div>
                )}
                <div className="mt-0.5 text-xs text-faint">{timeOfDay(r.at, tz)}</div>
              </div>
              {r.canRestore && (
                <button className="btn btn-outline h-7 shrink-0 text-xs" title={r.sentence ? "Reverse this" : `Set ${r.label.toLowerCase()} back to ${r.from}`}
                  onClick={async () => { if (await attempt((seen) => restoreValue(r.id, seen))) load(); }}>
                  <RotateCcw size={12} />Restore
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function TextVersions({ kind, id, canRestore, onRestore }: { kind: "page" | "task"; id: string; canRestore: boolean; onRestore: (b: FolioPartialBlock[]) => void }) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const [list, setList] = useState<{ id: number; created_at: number; created_by: string | null; text: string }[] | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => { run(() => docSnapshots(kind, id)).then((l) => { setList(l ?? []); setSel(l?.[0]?.id ?? null); }); }, [kind, id, run]);
  const cur = list?.find((s) => s.id === sel);
  return (
    <div className="flex h-[60vh] max-md:flex-col">
      <div className="flex-1 overflow-auto whitespace-pre-wrap border-r border-line p-5 text-sm leading-relaxed">
        {!list ? "Loading…" : !list.length ? <span className="text-muted">No saved versions yet. Folio saves a version at most every 10 minutes while the text is being edited.</span> : cur?.text || <span className="text-faint">(empty)</span>}
      </div>
      <div className="flex w-[260px] flex-col overflow-auto p-2 max-md:w-full">
        {list?.map((s) => (
          <button key={s.id} onClick={() => setSel(s.id)} className={cx("flex flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-hover", sel === s.id && "bg-active")}>
            <span className="font-medium">{dateTime(s.created_at, tz)}</span>
            <span className="flex items-center gap-1 text-xs text-muted"><Avatar user={userMap.get(s.created_by ?? "")} size={14} />{userMap.get(s.created_by ?? "")?.name ?? "Unknown"}</span>
          </button>
        ))}
        {canRestore && sel !== null && (
          <button className="btn btn-primary mt-auto justify-center" onClick={async () => {
            const blocks = await run(() => restoreSnapshot(kind, id, sel), "Version restored");
            if (blocks) onRestore(blocks);
          }}>Restore this version</button>
        )}
      </div>
    </div>
  );
}
