"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Lock, Plus, Warehouse } from "lucide-react";
import { Avatar, Modal, Popover, SelectList, cx, useAction, useToast } from "../ui";
import { useSession } from "../session";
import { createClient, createTask, findParkedTask } from "@/app/actions/work";
import { PRIORITIES, PALETTE } from "@/lib/types";
import { todayKey } from "@/lib/time";
import { ClientChip, PriorityChip, StatusChip } from "./chips";

type Where = "client" | "internal" | "personal";

export function NewTaskButton({ clientId, label = "New task", className = "btn btn-primary", personal }: { clientId?: string; label?: string; className?: string; personal?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "n" && e.altKey) { e.preventDefault(); setOpen(true); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)} title="New task (Alt+N)"><Plus size={15} />{label}</button>
      {open && <NewTaskDialog open onClose={() => setOpen(false)} clientId={clientId} personal={personal} />}
    </>
  );
}

const Field = ({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) => (
  <div className={className}><label className="mb-1.5 block text-xs font-medium tracking-wide text-muted">{label}</label>{children}</div>
);

export function NewTaskDialog({ open, onClose, clientId, personal }: { open: boolean; onClose: () => void; clientId?: string; personal?: boolean }) {
  const { me, users, clientMap, orderedClients, statusesForTeam, tz, teamList, teamCode } = useSession();
  const router = useRouter();
  const { run, pending } = useAction();
  const toast = useToast();
  const [parked, setParked] = useState<{ id: string; title: string; status: string } | null>(null);
  const remembered = (k: string) => (typeof window !== "undefined" ? localStorage.getItem(k) ?? "" : "");
  const initialClient = clientId ?? remembered("folio-last-client");
  const initialWhere: Where = personal ? "personal" : clientMap.get(initialClient)?.kind === "internal" ? "internal" : "client";
  const [where, setWhere] = useState<Where>(initialWhere);
  const [client, setClient] = useState<string>(initialClient);
  const [newClient, setNewClient] = useState("");
  const [newCode, setNewCode] = useState("");
  const [title, setTitle] = useState("");
  const [team, setTeam] = useState<string>(me.team ?? remembered("folio-last-team"));
  const [status, setStatus] = useState("");
  const [pendingNote, setPendingNote] = useState("");
  const [images, setImages] = useState("");
  const [assignees, setAssignees] = useState<string[]>([me.id]);
  const [start, setStart] = useState(todayKey(tz));
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState("medium");

  const pool = orderedClients.filter((c) => c.status !== "past" && c.kind === (where === "internal" ? "internal" : "client"));
  const validClient = pool.some((c) => c.id === client) ? client : "";
  const c = clientMap.get(validClient);
  const teamStatuses = statusesForTeam(where === "personal" ? null : team || null).filter((s) => s.kind === "open" || s.id === "done");
  const st = teamStatuses.some((s) => s.id === status) ? status : teamStatuses[0]?.id ?? "";

  // same name + same client already on Hold / Paused / Cancelled → creating opens that task instead
  useEffect(() => {
    setParked(null);
    if (where === "personal" || !validClient || !title.trim()) return;
    const t = setTimeout(() => { findParkedTask(validClient, title).then((r) => setParked(r && typeof r === "object" && "id" in r ? r : null)).catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [where, validClient, title]);

  async function submit() {
    if (parked && where !== "personal") {
      toast(`"${parked.title}" already exists (${parked.status}). Opened it instead of making a new one.`);
      onClose();
      router.push(`/tasks/${parked.id}`);
      return;
    }
    let cid = validClient;
    if (where === "personal") cid = "personal";
    else if (!cid && where === "client" && newClient.trim()) {
      const id = await run(() => createClient({ name: newClient.trim(), code: newCode.trim() || undefined, color: PALETTE[orderedClients.length % PALETTE.length] }));
      if (!id) return;
      cid = id;
    }
    if (!cid) return run(async () => { throw new Error(where === "internal" ? "Pick a workspace first" : "Pick a client first"); });
    const id = await run(() => createTask({
      clientId: cid, title, assignees, dueDate: due || null, priority, personal: where === "personal",
      team: where === "personal" ? null : team || null, status: st, pending: pendingNote, startDate: start,
      images: team === "GD" && images !== "" ? Number(images) : null,
    }));
    if (id) {
      try {
        if (where !== "personal") localStorage.setItem("folio-last-client", cid);
        localStorage.setItem("folio-last-team", team);
      } catch {}
      onClose();
      router.push(`/tasks/${id}`);
    }
  }

  const tab = (id: Where, icon: React.ReactNode, label: string) => (
    <button type="button" onClick={() => setWhere(id)}
      className={cx("flex flex-1 items-center justify-center gap-2 rounded-[var(--radius-sm)] py-1.5 text-[13px] transition-colors duration-[var(--dur-fast)]",
        where === id ? "bg-[var(--bg-card)] font-medium text-fg shadow-[var(--shadow-sm)]" : "text-muted hover:text-fg")}>
      {icon}{label}
    </button>
  );

  return (
    <Modal open={open} onClose={onClose} title="New task" width={640}>
      <form className="flex flex-col gap-5 p-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex gap-1 rounded-[var(--radius)] bg-subtle p-1">
          {tab("client", <Building2 size={14} />, "Client")}
          {tab("internal", <Warehouse size={14} />, "Internal")}
          {tab("personal", <Lock size={14} />, "Personal to-do")}
        </div>

        {where !== "personal" ? (
          <Field label={where === "client" ? "Client" : "Workspace"}>
            <div className="flex flex-wrap items-center gap-2">
              <Popover width={280} trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className="btn btn-outline h-9">
                  {c ? <ClientChip name={c.name} color={c.color} code={c.code} kind={c.kind} /> : <span className="text-faint">Choose…</span>}
                </button>
              )}>
                {(close) => (
                  <SelectList
                    items={pool.map((x) => ({ id: x.id, label: `${x.code ? x.code + " " : ""}${x.name}`, x }))}
                    value={validClient}
                    render={(i) => <ClientChip name={(i as any).x.name} color={(i as any).x.color} code={(i as any).x.code} />}
                    onPick={(id) => { setClient(id); setNewClient(""); close(); }}
                  />
                )}
              </Popover>
              {where === "client" && <>
                <span className="text-xs text-faint">or new</span>
                <input className="input h-9 w-[76px] uppercase" placeholder="Code" maxLength={8} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
                <input className="input h-9 max-w-[200px]" placeholder="Client name" value={newClient}
                  onChange={(e) => { setNewClient(e.target.value); if (e.target.value) setClient(""); }} />
              </>}
            </div>
          </Field>
        ) : (
          <p className="-mt-1 text-[13px] text-muted">Only you can see personal to-dos. They stay out of team check-ins and day history.</p>
        )}

        <Field label="Task">
          <input autoFocus className="input h-11 text-[16px]" placeholder="e.g. Homepage speed fix" value={title} onChange={(e) => setTitle(e.target.value)} />
          {parked && where !== "personal" && (
            <div className="mt-1.5 rounded-[var(--radius-sm)] bg-[var(--bg-hover)] px-2.5 py-1.5 text-[13px] text-muted">
              This client already has <b className="text-fg">{parked.title}</b> ({parked.status}). Creating will open that task instead.
            </div>
          )}
        </Field>

        {where !== "personal" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[auto_1fr]">
            <Field label="Team">
              <div className="flex gap-1">
                {[...teamList.map((t) => t.id as string), ""].map((t) => (
                  <button type="button" key={t || "none"} onClick={() => setTeam(t)}
                    className={cx("btn h-9 border px-3", team === t ? "border-[var(--accent)] bg-accent-soft font-semibold text-accent" : "border-line text-muted")}>
                    {t ? teamCode(t) : "None"}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Status">
              <Popover width={220} trigger={({ toggle }) => <button type="button" onClick={toggle} className="btn btn-outline h-9 w-full justify-start">{st && <StatusChip status={st} />}</button>}>
                {(close) => teamStatuses.map((s) => (
                  <button type="button" key={s.id} className="menu-item" onClick={() => { setStatus(s.id); close(); }}><StatusChip status={s.id} /></button>
                ))}
              </Popover>
            </Field>
          </div>
        )}

        <div className={cx("grid gap-4", team === "GD" && where !== "personal" ? "sm:grid-cols-[1fr_120px]" : "")}>
          <Field label="Pending / note (shows in check-ins)">
            <input className="input h-9" placeholder="e.g. Client confirmation pending" value={pendingNote} onChange={(e) => setPendingNote(e.target.value)} />
          </Field>
          {team === "GD" && where !== "personal" && (
            <Field label="Images">
              <input className="input h-9" type="number" min={0} placeholder="0" value={images} onChange={(e) => setImages(e.target.value)} />
            </Field>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {where !== "personal" && (
            <Field label="Assignees" className="col-span-2">
              <Popover width={260} trigger={({ toggle }) => (
                <button type="button" onClick={toggle} className="btn btn-outline h-9 w-full justify-start">
                  {assignees.length ? (
                    <span className="flex min-w-0 items-center gap-1">
                      {assignees.slice(0, 3).map((a) => <Avatar key={a} user={users.find((u) => u.id === a)} size={18} />)}
                      <span className="truncate text-sm">{assignees.length === 1 ? users.find((u) => u.id === assignees[0])?.name : `${assignees.length} people`}</span>
                    </span>
                  ) : <span className="text-faint">Nobody</span>}
                </button>
              )}>
                <SelectList multi items={users.filter((u) => u.active).map((u) => ({ id: u.id, label: u.name, u }))}
                  value={assignees}
                  render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
                  onPick={(id) => setAssignees((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))} />
              </Popover>
            </Field>
          )}
          <Field label="Start"><input type="date" className="input h-9" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Due"><input type="date" className="input h-9" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          {where === "personal" && (
            <Field label="Priority">
              <Popover trigger={({ toggle }) => <button type="button" onClick={toggle} className="btn btn-outline h-9 w-full justify-start"><PriorityChip priority={priority} /></button>}>
                {(close) => PRIORITIES.map((p) => (
                  <button type="button" key={p.id} className="menu-item" onClick={() => { setPriority(p.id); close(); }}><PriorityChip priority={p.id} /></button>
                ))}
              </Popover>
            </Field>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
          <span className="text-xs text-faint">{where === "personal" ? "Private to you." : "Creator + assignees can edit; everyone else can view."}</span>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={pending || !title.trim()}>{parked && where !== "personal" ? "Open existing task" : "Create task"}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
