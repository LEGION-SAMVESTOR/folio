"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { cx, Modal, useAction } from "@/components/ui";
import { createClient } from "@/app/actions/work";
import { CLIENT_STATUSES, PALETTE, type Client } from "@/lib/types";
import { minutesLabel, relative } from "@/lib/time";
import { useSession } from "@/components/session";

type Row = Client & { open_tasks: number; total_tasks: number; minutes: number; last_activity: number | null };

export function ClientsGrid({ clients }: { clients: Row[] }) {
  const { tz } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("active");
  const list = useMemo(() => clients.filter((c) => (status === "all" || c.status === status) && c.name.toLowerCase().includes(q.toLowerCase())), [clients, q, status]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-faint" />
          <input className="input h-8 w-[240px] pl-8" placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-md border border-line p-0.5 text-sm">
          {[...CLIENT_STATUSES.map((s) => [s.id, s.label]), ["all", "All"]].map(([id, label]) => (
            <button key={id} onClick={() => setStatus(id)} className={cx("rounded px-2.5 py-1", status === id ? "bg-active font-medium" : "text-muted hover:bg-hover")}>
              {label} <span className="text-faint">{id === "all" ? clients.length : clients.filter((c) => c.status === id).length}</span>
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted">{clients.length ? "No clients match." : "No clients yet. Add your first client to start logging work."}</div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
          {list.map((c) => (
            <Link key={c.id} href={`/clients/${c.id}`} className="card group flex flex-col gap-3 p-4 transition hover:shadow-md">
              <div className="flex items-center gap-3">
                {c.logo ? <img src={c.logo} alt="" className="h-10 w-10 rounded-lg object-cover" /> : (
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg text-lg font-bold text-white" style={{ background: c.color }}>{c.name.slice(0, 1).toUpperCase()}</span>
                )}
                <div className="min-w-0">
                  <div className="truncate font-semibold">{c.name}</div>
                  <div className="text-xs text-faint">{c.last_activity ? `Active ${relative(c.last_activity, tz)}` : "No activity yet"}</div>
                </div>
              </div>
              <div className="flex gap-4 text-sm">
                <span><b>{c.open_tasks}</b> <span className="text-muted">open</span></span>
                <span><b>{c.total_tasks}</b> <span className="text-muted">tasks</span></span>
                <span><b>{c.minutes ? minutesLabel(c.minutes) : "0m"}</b> <span className="text-muted">logged</span></span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

export function NewClientButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(PALETTE[Math.floor(Math.random() * PALETTE.length)]);
  const [contact, setContact] = useState("");
  const { run } = useAction();
  const router = useRouter();
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}><Plus size={15} />New client</button>
      <Modal open={open} onClose={() => setOpen(false)} title="New client" width={460}>
        <form className="flex flex-col gap-3 p-5" onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const id = await run(() => createClient({ name: name.trim(), color, contact }));
          if (id) { setOpen(false); setName(""); setContact(""); router.push(`/clients/${id}`); }
        }}>
          <input autoFocus className="input" placeholder="Client name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input" placeholder="Contact (optional) — name, phone, email" value={contact} onChange={(e) => setContact(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {PALETTE.map((p) => <button type="button" key={p} onClick={() => setColor(p)} className={cx("h-6 w-6 rounded-full", color === p && "ring-2 ring-offset-2 ring-[var(--accent)]")} style={{ background: p }} />)}
          </div>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={!name.trim()}>Create client</button></div>
        </form>
      </Modal>
    </>
  );
}
