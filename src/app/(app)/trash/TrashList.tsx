"use client";
import { useState } from "react";
import { BookOpen, CheckSquare, FileText, MessageSquare, RotateCcw, SlidersHorizontal, StickyNote, Trash2 } from "lucide-react";
import { EmptyState, Modal, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { useUndoAttempt } from "@/components/history/Undo";
import { deletePageForever, emptyTrash, restorePage } from "@/app/actions/pages";
import { restoreEntry, restoreTask } from "@/app/actions/work";
import { restoreComment, restoreValue } from "@/app/actions/history";
import { restoreGroup } from "@/app/actions/kb";
import type { TrashItem } from "@/lib/server/trash";
import { relative } from "@/lib/time";

const ICONS = { page: FileText, task: CheckSquare, entry: StickyNote, comment: MessageSquare, group: BookOpen, removed: SlidersHorizontal };
const FILTERS: { id: string; label: string; kinds: TrashItem["kind"][] }[] = [
  { id: "all", label: "All", kinds: [] }, { id: "pages", label: "Pages & notes", kinds: ["page", "group"] }, { id: "tasks", label: "Tasks & entries", kinds: ["task", "entry"] },
  { id: "other", label: "Other", kinds: ["comment", "removed"] },
];

export function TrashList({ items, mine }: { items: TrashItem[]; mine: number }) {
  const { userMap, tz } = useSession();
  const { run, pending } = useAction();
  const attempt = useUndoAttempt();
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [ask, setAsk] = useState<TrashItem | "all" | null>(null);
  const kinds = FILTERS.find((f) => f.id === show)!.kinds;
  const list = items.filter((i) => (!kinds.length || kinds.includes(i.kind)) && `${i.title} ${i.where}`.toLowerCase().includes(q.toLowerCase()));

  const restore = (i: TrashItem) => {
    if (i.kind === "removed") return attempt((seen) => restoreValue(Number(i.id), seen));
    return run(() => ({ page: restorePage, task: restoreTask, entry: restoreEntry, comment: restoreComment, group: restoreGroup })[i.kind as Exclude<TrashItem["kind"], "removed">](i.id));
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input h-8 w-[240px]" placeholder="Search the trash…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">{FILTERS.map((f) => <button key={f.id} data-on={show === f.id} onClick={() => setShow(f.id)}>{f.label}</button>)}</div>
        <button className="btn btn-outline ml-auto text-danger" disabled={!mine} onClick={() => setAsk("all")}><Trash2 size={14} />Empty trash</button>
      </div>
      {!list.length && <EmptyState icon={<Trash2 size={24} />} title={items.length ? "Nothing matches" : "The trash is empty"} />}
      {list.length > 0 && (
        <div className="panel rounded-[var(--radius-lg)] border border-line bg-card">
          {list.map((i) => {
            const Icon = ICONS[i.kind];
            return (
              <div key={i.kind + i.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
                <span className="flex w-5 shrink-0 justify-center text-faint">{i.icon ?? <Icon size={16} />}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{i.title}</div>
                  <div className="truncate text-xs text-muted">{i.where} · deleted {relative(i.at, tz)}{i.by && userMap.get(i.by) ? ` by ${userMap.get(i.by)!.name}` : ""}</div>
                </div>
                <button className="btn btn-outline h-7 shrink-0 text-xs" onClick={() => restore(i)}><RotateCcw size={12} />Restore</button>
                {i.erasable && <button className="icon-btn shrink-0" title="Delete for good" aria-label={`Delete ${i.title} for good`} onClick={() => setAsk(i)}><Trash2 size={15} /></button>}
              </div>
            );
          })}
        </div>
      )}
      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask === "all" ? "Empty trash?" : "Delete for good?"} width={460}>
        {ask && (
          <div className="flex flex-col gap-5 p-5 text-sm">
            {ask === "all" ? (
              <p>This permanently deletes the <b>{mine}</b> {mine === 1 ? "thing" : "things"} you put in the trash. It can't be undone. Anything other people deleted stays.</p>
            ) : (
              <p>This permanently deletes <b>{ask.title}</b> and everything inside it. It can't be undone.</p>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn btn-outline" onClick={() => setAsk(null)}>Cancel</button>
              <button className="btn bg-danger text-[var(--danger-fg)] hover:opacity-90 hover:bg-danger" disabled={pending} onClick={async () => {
                const ok = await run(() => (ask === "all" ? emptyTrash() : deletePageForever(ask.id)), ask === "all" ? "Trash emptied" : "Deleted for good");
                if (ok !== undefined) setAsk(null);
              }}>{ask === "all" ? "Empty trash" : "Delete for good"}</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
