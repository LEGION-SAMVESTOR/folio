"use client";
import { fillOf } from "@/lib/appearance";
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

type Mix = Record<string, { id: string; label: string; color: string; n: number }[]>;

export function ClientsGrid({ clients, mix, timeTracking }: { clients: Row[]; mix: Mix; timeTracking: boolean }) {
  const { tz } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("active");
  const list = useMemo(() => clients.filter((c) => (status === "all" || c.status === status) && `${c.code ?? ""} ${c.name}`.toLowerCase().includes(q.toLowerCase())), [clients, q, status]);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-faint" />
          <input className="input h-8 w-[240px] pl-8" placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="seg">
          {[...CLIENT_STATUSES.map((s) => [s.id, s.label]), ["all", "All"]].map(([id, label]) => (
            <button key={id} onClick={() => setStatus(id)} data-on={status === id}>
              {label} <span className="tabular-nums">{id === "all" ? clients.length : clients.filter((c) => c.status === id).length}</span>
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <div className="empty"><Search size={22} /><div className="text-sm">{clients.length ? "No clients match." : "No clients yet. Add your first client to start logging work."}</div></div>
      ) : (
        <div className="panel @container overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
          {list.map((c, i) => {
            const parts = mix[c.id] ?? [];
            const text = parts.map((x) => `${x.n} ${x.label}`).join(", ");
            return (
              <Link key={c.id} href={`/clients/${c.id}`} className={cx("flex items-center gap-4 px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-hover", i > 0 && "border-t border-line")}>
                {c.logo ? <img src={c.logo} alt="" className="h-10 w-10 shrink-0 rounded-[var(--radius)] object-cover" /> : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius)] text-[13px] font-bold" style={fillOf(c.color)}>{(c.code || c.name.slice(0, 1)).toUpperCase().slice(0, 3)}</span>
                )}
                <div className="min-w-0 flex-[2]">
                  <div className="flex items-center gap-2"><span className="truncate font-semibold">{c.name}</span>{c.kind === "internal" && <span className="chip border border-line text-muted">internal</span>}</div>
                  <div className="text-xs text-muted" suppressHydrationWarning>{c.last_activity ? `Active ${relative(c.last_activity, tz)}` : "No activity yet"}{timeTracking && c.minutes ? ` · ${minutesLabel(c.minutes)} logged` : ""}</div>
                </div>
                <div className="min-w-0 flex-[3] @max-2xl:hidden" title={text}>
                  {parts.length > 0 ? <>
                    <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-full">
                      {parts.map((x) => <span key={x.id} style={{ flexGrow: x.n, background: `var(--status-${x.id}, ${x.color})` }} />)}
                    </div>
                    <div className="mt-1.5 truncate text-xs text-muted">{text}</div>
                  </> : <div className="text-xs text-muted">Nothing open</div>}
                </div>
                <div className={cx("w-[72px] shrink-0 text-right text-sm tabular-nums", !c.open_tasks && "text-faint")}><b className="text-[17px]">{c.open_tasks}</b> open</div>
              </Link>
            );
          })}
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
