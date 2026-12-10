"use client";
import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { deletePageForever, restorePage } from "@/app/actions/pages";
import { restoreTask } from "@/app/actions/work";
import { relative } from "@/lib/time";

export function TrashList({ pages, tasks }: {
  pages: { id: string; title: string; icon: string | null; kind: string; trashed_at: number; trashed_by: string | null; parent_title: string | null }[];
  tasks: { id: string; title: string; number: number; client_name: string; deleted_at: number }[];
}) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const [q, setQ] = useState("");
  const f = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  return (
    <>
      <input className="input mb-4 h-8 w-[280px]" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} />
      <h2 className="mb-2 text-sm font-semibold text-muted">Pages</h2>
      {!pages.length && <div className="mb-6 text-sm text-faint">No pages in the trash.</div>}
      {pages.filter((p) => f(p.title)).map((p) => (
        <div key={p.id} className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-hover">
          <span className="w-5 text-center">{p.icon ?? "📄"}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{p.title || "Untitled"}{p.kind === "row" ? <span className="text-faint"> · row</span> : null}</div>
            <div className="text-xs text-faint">{p.parent_title ? `In ${p.parent_title} · ` : ""}Deleted {relative(p.trashed_at, tz)} by {userMap.get(p.trashed_by ?? "")?.name ?? "someone"}</div>
          </div>
          <button className="btn" onClick={() => run(() => restorePage(p.id), "Restored")}><RotateCcw size={14} />Restore</button>
          <button className="btn text-danger" onClick={() => confirm(`Delete “${p.title || "Untitled"}” and its sub-pages permanently? This can't be undone (except from a backup).`) && run(() => deletePageForever(p.id), "Deleted permanently")}><Trash2 size={14} /></button>
        </div>
      ))}
      <h2 className="mb-2 mt-8 text-sm font-semibold text-muted">Tasks you deleted</h2>
      {!tasks.length && <div className="text-sm text-faint">No deleted tasks.</div>}
      {tasks.filter((t) => f(t.title) || f(t.client_name)).map((t) => (
        <div key={t.id} className="flex items-center gap-3 rounded px-2 py-1.5 hover:bg-hover">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">#{t.number} {t.title}</div>
            <div className="text-xs text-faint">{t.client_name} · deleted {relative(t.deleted_at, tz)}</div>
          </div>
          <button className="btn" onClick={() => run(() => restoreTask(t.id), "Task restored")}><RotateCcw size={14} />Restore</button>
        </div>
      ))}
    </>
  );
}
