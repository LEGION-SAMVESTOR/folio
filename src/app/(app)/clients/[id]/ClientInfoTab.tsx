"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink, Pencil, Plus, StickyNote, X } from "lucide-react";
import { Popover, SelectList, useAction, useToast } from "@/components/ui";
import { saveClientInfo } from "@/app/actions/custom";
import { readInfo, type ClientInfo } from "@/lib/clientinfo";
import { cleanUrl, linkText } from "@/lib/taskfields";

type Note = { id: string; title: string };
const LINK_IDEAS = ["Store", "Store admin", "Figma", "Drive folder", "Analytics"];

/** Everything the team needs to hand about a client, in one place. */
export function ClientInfoTab({ clientId, info, notes, editable }: { clientId: string; info: string; notes: Note[]; editable: boolean }) {
  const { run, pending } = useAction();
  const toast = useToast();
  const [saved, setSaved] = useState(() => readInfo(info));
  useEffect(() => setSaved(readInfo(info)), [info]);
  const [draft, setDraft] = useState<ClientInfo | null>(null);
  const x = draft ?? saved;
  const edit = (p: Partial<ClientInfo>) => setDraft({ ...x, ...p });
  const save = async () => {
    const bad = draft!.links.find((l) => (l.url.trim() || l.label.trim()) && !cleanUrl(l.url));
    if (bad) return toast(`“${bad.label || bad.url}” needs a web address, like https://example.com`, "error");
    if (await run(() => saveClientInfo(clientId, draft!), "Saved")) setDraft(null);
  };
  const saveNotes = (ids: string[]) => run(() => saveClientInfo(clientId, { ...saved, notes: ids }));
  const linked = saved.notes.map((id) => notes.find((n) => n.id === id)).filter((n): n is Note => !!n);
  const hidden = saved.notes.length - linked.length;

  return (
    <div className="mb-8 flex max-w-[900px] flex-col gap-4">
      <section className="card p-5">
        <div className="mb-4 flex items-center gap-2">
          <h2 className="section-title">Links, people and themes</h2>
          {editable && !draft && <button className="btn btn-outline ml-auto h-8" onClick={() => setDraft(saved)}><Pencil size={13} />Edit</button>}
        </div>
        {draft ? (
          <div className="flex flex-col gap-5">
            <Rows title="Links" items={draft.links} blank={{ label: LINK_IDEAS[draft.links.length] ?? "", url: "" }} onChange={(links) => edit({ links })} add="Add a link"
              row={(l, set) => <><input className="input h-8 w-36" aria-label="Link name" placeholder="Name" value={l.label} onChange={(e) => set({ ...l, label: e.target.value })} /><input className="input h-8 min-w-[160px] flex-1" aria-label="Web address" inputMode="url" placeholder="https://" value={l.url} onChange={(e) => set({ ...l, url: e.target.value })} /></>} />
            <Rows title="People" items={draft.people} blank={{ name: "", role: "", contact: "" }} onChange={(people) => edit({ people })} add="Add a person"
              row={(p, set) => <><input className="input h-8 w-40 max-sm:flex-1" aria-label="Name" placeholder="Name" value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} /><input className="input h-8 w-36 max-sm:flex-1" aria-label="Role" placeholder="Role" value={p.role} onChange={(e) => set({ ...p, role: e.target.value })} /><input className="input h-8 min-w-[160px] flex-1" aria-label="Phone or email" placeholder="Phone or email" value={p.contact} onChange={(e) => set({ ...p, contact: e.target.value })} /></>} />
            <Rows title="Themes" items={draft.themes} blank={{ name: "", note: "" }} onChange={(themes) => edit({ themes })} add="Add a theme"
              row={(t, set) => <><input className="input h-8 w-52 max-sm:flex-1" aria-label="Theme name" placeholder="Theme name" value={t.name} onChange={(e) => set({ ...t, name: e.target.value })} /><input className="input h-8 min-w-[160px] flex-1" aria-label="Note" placeholder="e.g. live, work in progress, backup" value={t.note} onChange={(e) => set({ ...t, note: e.target.value })} /></>} />
            <p className="text-xs text-muted">Everyone in Folio can see this, so leave passwords out.</p>
            <div className="flex gap-2"><button className="btn btn-primary" disabled={pending} onClick={save}>Save</button><button className="btn" onClick={() => setDraft(null)}>Cancel</button></div>
          </div>
        ) : !saved.links.length && !saved.people.length && !saved.themes.length ? (
          <p className="text-sm text-muted">Nothing here yet.{editable && " Add store links, who to contact, and which theme is live."}</p>
        ) : (
          <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
            {saved.links.length > 0 && <Group title="Links">{saved.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noreferrer noopener" className="group/l flex min-w-0 items-center gap-2 text-sm" title={l.url}><span className="shrink-0 font-medium text-accent group-hover/l:underline">{l.label || linkText(l.url)}</span>{l.label && <span className="truncate text-muted">{linkText(l.url)}</span>}<ExternalLink size={12} className="shrink-0 text-faint" /></a>)}</Group>}
            {saved.people.length > 0 && <Group title="People">{saved.people.map((p, i) => <div key={i} className="text-sm"><span className="font-medium">{p.name}</span>{p.role && <span className="text-muted"> · {p.role}</span>}{p.contact && <div className="select-all break-words text-muted">{p.contact}</div>}</div>)}</Group>}
            {saved.themes.length > 0 && <Group title="Themes">{saved.themes.map((t, i) => <div key={i} className="text-sm"><span className="font-medium">{t.name}</span>{t.note && <span className="text-muted"> · {t.note}</span>}</div>)}</Group>}
          </div>
        )}
      </section>

      <section className="card p-5">
        <div className="flex items-center gap-2"><h2 className="section-title">Related notes</h2>
          {editable && <span className="ml-auto"><Popover align="end" width={268} trigger={({ toggle }) => <button className="btn btn-outline h-8" onClick={toggle}><Plus size={13} />Add a note</button>}>
            <SelectList multi items={notes.map((n) => ({ id: n.id, label: n.title || "Untitled" }))} value={saved.notes} onPick={(id) => saveNotes(saved.notes.includes(id) ? saved.notes.filter((n) => n !== id) : [...saved.notes, id])} />
          </Popover></span>}
        </div>
        {linked.length ? (
          <ul className="mt-3 flex flex-col">{linked.map((n) => (
            <li key={n.id} className="group flex items-center gap-2 text-sm"><Link href={`/p/${n.id}`} className="flex min-w-0 flex-1 items-center gap-2 py-1 hover:underline"><StickyNote size={14} className="shrink-0 text-muted" /><span className="truncate">{n.title || "Untitled"}</span></Link>
              {editable && <button className="icon-btn opacity-0 focus-visible:opacity-100 group-hover:opacity-100" title="Take it off this client" onClick={() => saveNotes(saved.notes.filter((x) => x !== n.id))}><X size={13} /></button>}</li>
          ))}</ul>
        ) : <p className="mt-2 text-sm text-muted">Link notes from the Knowledge Base so they're easy to find from here.</p>}
        {hidden > 0 && <p className="mt-2 text-xs text-muted">{hidden} more you can't open.</p>}
      </section>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="min-w-0"><div className="mb-1.5 text-xs font-medium text-muted">{title}</div><div className="flex flex-col gap-1.5">{children}</div></div>;
}

function Rows<T>({ title, items, blank, row, onChange, add }: { title: string; items: T[]; blank: T; row: (x: T, set: (x: T) => void) => React.ReactNode; onChange: (l: T[]) => void; add: string }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-muted">{title}</div>
      <div className="flex flex-col gap-2">
        {items.map((x, i) => <div key={i} className="flex flex-wrap items-center gap-2">{row(x, (n) => onChange(items.map((y, j) => (j === i ? n : y))))}<button className="icon-btn" title="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}><X size={14} /></button></div>)}
        <button className="btn h-8 self-start text-muted" onClick={() => onChange([...items, blank])}><Plus size={14} />{add}</button>
      </div>
    </div>
  );
}
