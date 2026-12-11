"use client";
import { fillOf } from "@/lib/appearance";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { History, Star } from "lucide-react";
import { cx, useAction } from "@/components/ui";
import { HistoryDialog } from "@/components/history/HistoryDialog";
import { useSession } from "@/components/session";
import { updateClient } from "@/app/actions/work";
import { toggleFavorite } from "@/app/actions/social";
import { uploadFile } from "@/components/editor/EditorMenus";
import { CLIENT_STATUSES, ENTRY_TYPES, PALETTE, type Client } from "@/lib/types";
import { minutesLabel } from "@/lib/time";
import { ExportButtons } from "@/components/worklog/DayViews";

export function ClientHeader({ client, stats, favorite, actions }: { client: Client; stats: { open: number; done: number; minutes: number; entries: number }; favorite: boolean; actions: React.ReactNode }) {
  const { run } = useAction();
  const [name, setName] = useState(client.name);
  useEffect(() => setName(client.name), [client.name]);
  const [historyOpen, setHistoryOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-start gap-4">
      {client.logo ? <img src={client.logo} alt="" className="h-14 w-14 rounded-xl object-cover" /> : (
        <span className="flex h-14 w-14 items-center justify-center rounded-xl text-2xl font-bold" style={fillOf(client.color)}>{client.name.slice(0, 1).toUpperCase()}</span>
      )}
      <div className="min-w-0 flex-1">
        <input className="w-full bg-transparent font-display text-[26px] font-bold leading-tight outline-none" value={name} onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== client.name && run(() => updateClient(client.id, { name }))} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        <div className="mt-1 flex flex-wrap items-center gap-4 text-sm text-muted">
          <select className="input h-7 w-auto py-0" value={client.status} onChange={(e) => run(() => updateClient(client.id, { status: e.target.value }))}>
            {CLIENT_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <span><b className="text-[var(--fg)]">{stats.open}</b> open · <b className="text-[var(--fg)]">{stats.done}</b> done</span>
          <span><b className="text-[var(--fg)]">{stats.entries}</b> entries</span>
          {stats.minutes > 0 && <span><b className="text-[var(--fg)]">{minutesLabel(stats.minutes)}</b> logged</span>}
        </div>
      </div>
      <div className="no-print flex items-center gap-2">
        <button className="icon-btn" title="History" onClick={() => setHistoryOpen(true)}><History size={16} /></button>
        <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} entity="client" id={client.id} />
        <button className="icon-btn" title="Favorite" onClick={() => run(() => toggleFavorite("client", client.id))}><Star size={16} className={favorite ? "fill-[var(--warning)] text-[var(--warning)]" : ""} /></button>
        {actions}
      </div>
    </div>
  );
}

export function ClientAbout({ client }: { client: Client }) {
  const { run } = useAction();
  const [contact, setContact] = useState(client.contact);
  const [notes, setNotes] = useState(client.notes);
  useEffect(() => setContact(client.contact), [client.contact]);
  useEffect(() => setNotes(client.notes), [client.notes]);
  return (
    <div className="grid max-w-[900px] gap-6">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-muted">Contact</span>
        <textarea className="input min-h-[70px]" value={contact} onChange={(e) => setContact(e.target.value)} onBlur={() => contact !== client.contact && run(() => updateClient(client.id, { contact }))} placeholder="Name, phone, email, address…" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-muted">Notes</span>
        <textarea className="input min-h-[200px]" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== client.notes && run(() => updateClient(client.id, { notes }))} placeholder="Anything the team should know about this client: logins location, preferences, scope…" />
      </label>
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-muted">Colour</span>
        <div className="flex flex-wrap gap-1.5">
          {PALETTE.map((p) => <button key={p} onClick={() => run(() => updateClient(client.id, { color: p }))} className={cx("h-6 w-6 rounded-full", client.color === p && "ring-2 ring-offset-2 ring-[var(--accent)]")} style={{ background: p }} />)}
        </div>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium text-muted">Logo</span>
        <label className="btn cursor-pointer">Upload<input type="file" accept="image/*" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          const url = await run(() => uploadFile(f)); if (url) run(() => updateClient(client.id, { logo: url }));
        }} /></label>
        {client.logo && <button className="btn text-muted" onClick={() => run(() => updateClient(client.id, { logo: null }))}>Remove</button>}
      </div>
    </div>
  );
}

export function TimelineFilters({ person, type, from, to, exportHref, count, minutes }: { clientId: string; person: string; type: string; from: string; to: string; exportHref: string; count: number; minutes: number }) {
  const router = useRouter();
  const path = usePathname();
  const { users } = useSession();
  const set = (k: string, v: string) => {
    const u = new URL(location.href);
    if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
    router.push(`${path}${u.search}`);
  };
  return (
    <div className="no-print flex flex-wrap items-center gap-2 text-sm">
      <select className="input h-8 w-auto" value={person} onChange={(e) => set("person", e.target.value)}>
        <option value="">Everyone</option>
        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
      <select className="input h-8 w-auto" value={type} onChange={(e) => set("type", e.target.value)}>
        <option value="">All types</option>
        {ENTRY_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      </select>
      <span className="text-muted">From</span><input type="date" className="input h-8 w-[150px]" value={from} onChange={(e) => set("from", e.target.value)} />
      <span className="text-muted">to</span><input type="date" className="input h-8 w-[150px]" value={to} onChange={(e) => set("to", e.target.value)} />
      <span className="ml-auto text-muted">{count} entries{minutes ? ` · ${minutesLabel(minutes)}` : ""}</span>
      <ExportButtons href={exportHref} />
    </div>
  );
}
