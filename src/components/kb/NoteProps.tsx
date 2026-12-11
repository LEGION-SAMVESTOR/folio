"use client";
import { useState } from "react";
import { Archive, Check, CircleDot, Hash, Notebook, Plus, X } from "lucide-react";
import Link from "next/link";
import { Popover, useAction } from "@/components/ui";
import { createGroup, updateNote } from "@/app/actions/kb";
import { NOTE_STATUSES, type KbGroup, type NoteMeta } from "@/lib/types";
import "./kb.css";

/** Where a note lives: its status, its one notebook, and any number of topics. */
export function NoteProps({ id, note, canEdit }: { id: string; note: NoteMeta; canEdit: boolean }) {
  const { run } = useAction();
  const byId = new Map(note.groups.map((g) => [g.id, g]));
  const book = note.notebook_id ? byId.get(note.notebook_id) : null;
  const topics = note.topics.flatMap((t) => byId.get(t) ?? []);
  const set = (patch: Parameters<typeof updateNote>[1]) => run(() => updateNote(id, patch));
  return (
    <div className="mb-3 border-b border-line pb-3">
      {note.archived && (
        <div className="mb-2 flex items-center gap-2 rounded-[var(--radius)] bg-subtle px-3 py-2 text-sm">
          <Archive size={14} className="text-muted" /><span className="flex-1">Archived: hidden from the lists, but search still finds it.</span>
          {canEdit && <button className="btn btn-outline h-7" onClick={() => set({ archived: false })}>Take out</button>}
        </div>
      )}
      <div className="prop-row">
        <div className="prop-label"><CircleDot size={15} />Status</div>
        <div className="seg kb-status-seg">
          {NOTE_STATUSES.map((s) => (
            <button key={s.id} disabled={!canEdit} data-on={note.status === s.id} onClick={() => note.status !== s.id && set({ status: s.id })}><span className="kb-status" data-status={s.id} style={{ color: "inherit", fontSize: "inherit" }}>{s.label}</span></button>
          ))}
        </div>
      </div>
      <div className="prop-row">
        <div className="prop-label"><Notebook size={15} />Notebook</div>
        <div className="flex items-center gap-1">
          <GroupPicker kind="notebook" groups={note.groups} picked={note.notebook_id ? [note.notebook_id] : []} disabled={!canEdit} onPick={(g) => set({ notebook_id: g === note.notebook_id ? null : g })}>
            {book ? <><span className="h-3.5 w-1.5 rounded-sm" style={{ background: book.color }} />{book.icon} {book.name}</> : <span className="text-faint">None</span>}
          </GroupPicker>
          {book && <Link href={`/kb/group/${book.id}`} className="text-xs text-muted hover:text-fg">Open</Link>}
        </div>
      </div>
      <div className="prop-row">
        <div className="prop-label"><Hash size={15} />Topics</div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {topics.map((t) => (
            <span key={t.id} className="chip gap-1.5 bg-subtle">
              <span className="h-2 w-2 rounded-full" style={{ background: t.color }} /><Link href={`/kb/group/${t.id}`} className="hover:underline">{t.name}</Link>
              {canEdit && <button className="text-muted hover:text-fg" aria-label={`Remove ${t.name}`} onClick={() => set({ topics: note.topics.filter((x) => x !== t.id) })}><X size={12} /></button>}
            </span>
          ))}
          <GroupPicker kind="topic" groups={note.groups} picked={note.topics} disabled={!canEdit} multi onPick={(g) => set({ topics: note.topics.includes(g) ? note.topics.filter((x) => x !== g) : [...note.topics, g] })}>
            {topics.length ? <Plus size={14} className="text-muted" /> : <span className="text-faint">{canEdit ? "Add topic" : "None"}</span>}
          </GroupPicker>
        </div>
      </div>
    </div>
  );
}

function GroupPicker({ kind, groups, picked, onPick, multi, disabled, children }: {
  kind: "notebook" | "topic"; groups: KbGroup[]; picked: string[]; onPick: (id: string) => void; multi?: boolean; disabled?: boolean; children: React.ReactNode;
}) {
  const { run } = useAction();
  const [q, setQ] = useState("");
  const list = groups.filter((g) => g.kind === kind && g.name.toLowerCase().includes(q.trim().toLowerCase()));
  const exact = groups.some((g) => g.kind === kind && g.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <Popover disabled={disabled} width={250} onOpen={() => setQ("")} trigger={({ toggle }) => <button className="btn -ml-2 h-7" style={disabled ? { cursor: "default" } : undefined} onClick={toggle}>{children}</button>}>
      {(close) => {
        const pick = (id: string) => { if (!multi) close(); onPick(id); };
        const make = async () => { const id = await run(() => createGroup(kind, { name: q })); if (id) { setQ(""); pick(id); } };
        return (
          <>
            <input autoFocus className="input mb-1 h-8" placeholder={`Find or make a ${kind}…`} value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key !== "Enter" || !q.trim()) return; if (list[0]) pick(list[0].id); else make(); }} />
            {list.map((g) => (
              <button key={g.id} className="menu-item" onClick={() => pick(g.id)}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: g.color }} /><span className="min-w-0 flex-1 truncate">{g.icon} {g.name}</span>
                {picked.includes(g.id) && <Check size={14} className="text-accent" />}
              </button>
            ))}
            {q.trim() && !exact && <button className="menu-item" onClick={make}><Plus size={14} /><span className="truncate">New {kind} “{q.trim()}”</span></button>}
            {!list.length && !q.trim() && <div className="px-2 py-1.5 text-sm text-muted">No {kind}s yet. Type a name to make one.</div>}
          </>
        );
      }}
    </Popover>
  );
}
