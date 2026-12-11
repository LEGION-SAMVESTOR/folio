"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Modal, useAction } from "@/components/ui";
import { FieldIcon } from "@/components/worklog/TaskFieldValue";
import { archiveTaskField, moveTaskField, saveTaskField } from "@/app/actions/custom";
import { FIELD_TYPES, type TaskField } from "@/lib/taskfields";
import { Block } from "./WorkSetup";

type Draft = { id?: string; name: string; type: string; options: string; in_list: boolean };
const IDEAS: Omit<Draft, "id">[] = [
  { name: "Store link", type: "url", options: "", in_list: true }, { name: "Figma link", type: "url", options: "", in_list: true },
  { name: "Page type", type: "select", options: "Product page\nCollection page\nHome page\nLanding page\nOther", in_list: false },
];

export function Fields({ fields }: { fields: TaskField[] }) {
  const { run, pending } = useAction();
  const [draft, setDraft] = useState<Draft | null>(null);
  const live = fields.filter((f) => !f.archived_at), gone = fields.filter((f) => f.archived_at);
  const typeName = (t: string) => FIELD_TYPES.find((x) => x.id === t)?.label ?? t;
  const ideas = IDEAS.filter((i) => !fields.some((f) => f.name.toLowerCase() === i.name.toLowerCase()));

  return (
    <div className="flex flex-col gap-5">
      <Block title="Task fields" hint="Extra details every task can hold. They appear on the task page, under the built-in ones.">
        {live.length > 0 && (
          <div className="mb-4 flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
            {live.map((f, i) => (
              <div key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="text-muted"><FieldIcon type={f.type} /></span>
                <button className="min-w-0 flex-1 truncate text-left font-medium hover:underline" onClick={() => setDraft({ id: f.id, name: f.name, type: f.type, options: f.options.join("\n"), in_list: !!f.in_list })}>{f.name}</button>
                <span className="text-xs text-muted max-sm:hidden">{typeName(f.type)}{f.in_list ? " · in lists" : ""}</span>
                <button className="icon-btn" title="Move up" disabled={i === 0} onClick={() => run(() => moveTaskField(f.id, -1))}><ArrowUp size={14} /></button>
                <button className="icon-btn" title="Move down" disabled={i === live.length - 1} onClick={() => run(() => moveTaskField(f.id, 1))}><ArrowDown size={14} /></button>
                <button className="btn h-7 text-xs" onClick={() => run(() => archiveTaskField(f.id, true), `${f.name} is hidden. What was filled in is kept.`)}>Hide</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" onClick={() => setDraft({ name: "", type: "text", options: "", in_list: false })}><Plus size={14} />Add a field</button>
          {ideas.length > 0 && <span className="ml-2 text-sm text-muted">or start with</span>}
          {ideas.map((i) => <button key={i.name} className="btn btn-outline" onClick={() => setDraft(i)}>{i.name}</button>)}
        </div>
      </Block>
      {gone.length > 0 && (
        <Block title="Hidden fields" hint="Bring one back and everything filled in comes back with it.">
          <div className="flex flex-wrap gap-2">{gone.map((f) => <button key={f.id} className="btn btn-outline" onClick={() => run(() => archiveTaskField(f.id, false), `${f.name} is back`)}><FieldIcon type={f.type} size={14} />{f.name}</button>)}</div>
        </Block>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Change field" : "New field"} width={440}>
        {draft && (
          <form className="flex flex-col gap-4 p-5" onSubmit={async (e) => { e.preventDefault(); if (await run(() => saveTaskField({ ...draft, options: draft.options.split("\n") }), "Saved")) setDraft(null); }}>
            <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Name</span>
              <input className="input h-9" autoFocus maxLength={40} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Kind</span>
              <select className="input h-9" value={draft.type} disabled={!!draft.id} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>{FIELD_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
              {draft.id && <span className="mt-1 block text-xs text-muted">The kind can't change once a field exists.</span>}</label>
            {draft.type === "select" && <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Choices, one per line</span>
              <textarea className="input min-h-[120px]" value={draft.options} onChange={(e) => setDraft({ ...draft, options: e.target.value })} /></label>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.in_list} onChange={(e) => setDraft({ ...draft, in_list: e.target.checked })} />Also show it in task lists</label>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setDraft(null)}>Cancel</button><button className="btn btn-primary" disabled={pending || !draft.name.trim()}>Save field</button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
