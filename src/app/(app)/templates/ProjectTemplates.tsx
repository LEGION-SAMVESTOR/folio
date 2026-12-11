"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Trash2, X } from "lucide-react";
import { Avatar, AvatarStack, cx, Modal, Popover, SelectList, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { ClientChip } from "@/components/worklog/chips";
import { deleteProjectTemplate, saveProjectTemplate, startProject } from "@/app/actions/custom";
import { taskTitle, type ProjectTemplate, type TemplateTask } from "@/lib/projecttemplates";
import { addDays, isValidDay, shortDate, todayKey } from "@/lib/time";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const newTask = (p: Partial<TemplateTask> = {}): TemplateTask => ({ title: "", assignees: [], start: 0, due: null, priority: "medium", note: "", ...p });
const STARTER: TemplateTask[] = [newTask({ title: "Collect content and images", due: 2 }), newTask({ title: "Design", start: 2, due: 5 }), newTask({ title: "Build the page", start: 5, due: 9 }), newTask({ title: "Check on phone and desktop", start: 9, due: 10 }), newTask({ title: "Send preview to client", start: 10, due: 11 })];

type Draft = { id?: string; name: string; description: string; team: string | null; tasks: TemplateTask[] };

export function ProjectTemplates({ items, client }: { items: ProjectTemplate[]; client: string | null }) {
  const { me, userMap, teamList } = useSession();
  const { run, pending } = useAction();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [using, setUsing] = useState<ProjectTemplate | null>(null);
  const team = teamList.some((t) => t.id === me.team) ? me.team! : teamList[0]?.id ?? null;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="section-title">Project templates</h2>
        <button className="btn btn-outline ml-auto" onClick={() => setDraft({ name: "", description: "", team, tasks: [newTask()] })}><Plus size={14} />New template</button>
      </div>
      {!items.length ? (
        <div className="empty">
          <ListChecks size={22} /><div className="font-medium text-fg">No project templates yet</div>
          <div className="max-w-[420px] text-sm">Work that always follows the same steps can start from one. Pick a client and a start date, and every task is made with its people and dates.</div>
          <button className="btn btn-primary mt-2" onClick={() => setDraft({ name: "New product page", description: "", team, tasks: STARTER })}>Start with “New product page”</button>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius-lg)] border border-line bg-card">
          {items.map((t) => {
            const people = [...new Set(t.tasks.flatMap((x) => x.assignees))];
            const last = Math.max(...t.tasks.map((x) => x.due ?? x.start));
            const mine = t.created_by === me.id || !!me.is_admin;
            return (
              <div key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-[180px] flex-1">
                  <div className="font-medium">{t.name}</div>
                  <div className="text-sm text-muted">{t.tasks.length} {t.tasks.length === 1 ? "task" : "tasks"}{last > 0 && ` over ${days(last)}`}{t.description && ` · ${t.description}`}</div>
                </div>
                <AvatarStack users={people.map((p) => userMap.get(p))} size={22} max={5} />
                {mine && <span className="flex">
                  <button className="icon-btn" title="Change this template" onClick={() => setDraft(t)}><Pencil size={14} /></button>
                  <button className="icon-btn" title="Delete this template" onClick={() => run(() => deleteProjectTemplate(t.id), "Template deleted. Tasks made from it stay.")}><Trash2 size={14} /></button>
                </span>}
                <button className="btn btn-primary" onClick={() => setUsing(t)}>Use</button>
              </div>
            );
          })}
        </div>
      )}
      {draft && <EditTemplate draft={draft} pending={pending} onClose={() => setDraft(null)} onSave={async (d) => { if (await run(() => saveProjectTemplate(d), "Template saved")) setDraft(null); }} />}
      {using && <UseTemplate t={using} client={client} onClose={() => setUsing(null)} />}
    </section>
  );
}

function PeoplePick({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { users, userMap } = useSession();
  return (
    <Popover width={260} trigger={({ toggle }) => <button type="button" className="btn btn-outline h-8 min-w-[92px] px-2" aria-label="Who does it" onClick={toggle}>{value.length ? <AvatarStack users={value.map((v) => userMap.get(v))} size={18} max={3} /> : <span className="text-muted">Nobody</span>}</button>}>
      <SelectList multi items={users.filter((u) => u.active || value.includes(u.id)).map((u) => ({ id: u.id, label: u.name, u }))} value={value} render={(i) => <><Avatar user={i.u} size={18} />{i.label}</>}
        onPick={(id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])} />
    </Popover>
  );
}

function EditTemplate({ draft, pending, onClose, onSave }: { draft: Draft; pending: boolean; onClose: () => void; onSave: (d: Draft) => void }) {
  const { teamList } = useSession();
  const [d, setD] = useState(draft);
  const set = (i: number, p: Partial<TemplateTask>) => setD({ ...d, tasks: d.tasks.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const move = (i: number, by: number) => { const l = [...d.tasks]; [l[i], l[i + by]] = [l[i + by], l[i]]; setD({ ...d, tasks: l }); };
  const num = (v: string) => (v === "" ? null : Math.max(0, Math.min(365, Number(v))));
  return (
    <Modal open onClose={onClose} title={d.id ? "Change template" : "New project template"} width={860}>
      <form className="flex flex-col gap-5 p-5" onSubmit={(e) => { e.preventDefault(); onSave(d); }}>
        <div className="flex flex-wrap gap-4">
          <label className="min-w-[200px] flex-1 text-sm"><span className="mb-1 block text-xs font-medium text-muted">Name</span><input className="input h-9" autoFocus maxLength={80} placeholder="e.g. New product page" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></label>
          <label className="min-w-[200px] flex-1 text-sm"><span className="mb-1 block text-xs font-medium text-muted">What it's for (optional)</span><input className="input h-9" maxLength={300} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></label>
          {teamList.length > 1 && <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Team</span><select className="input h-9 w-auto" value={d.team ?? ""} onChange={(e) => setD({ ...d, team: e.target.value || null })}><option value="">No team</option>{teamList.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select></label>}
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Tasks <span className="font-normal">· days count from the date you start the project</span></div>
          <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
            {d.tasks.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className="w-5 text-xs tabular-nums text-muted">{i + 1}</span>
                <input className="input h-8 min-w-[170px] flex-1" aria-label={`Task ${i + 1}`} placeholder="What needs doing" value={t.title} onChange={(e) => set(i, { title: e.target.value })} />
                <PeoplePick value={t.assignees} onChange={(assignees) => set(i, { assignees })} />
                <label className="flex items-center gap-1.5 text-xs text-muted">Starts day<input type="number" min={0} max={365} className="input h-8 w-16" value={t.start} onChange={(e) => set(i, { start: num(e.target.value) ?? 0 })} /></label>
                <label className={cx("flex items-center gap-1.5 text-xs", t.due !== null && t.due < t.start ? "text-danger" : "text-muted")}>Due day<input type="number" min={0} max={365} className="input h-8 w-16" placeholder="–" value={t.due ?? ""} onChange={(e) => set(i, { due: num(e.target.value) })} /></label>
                <span className="flex">
                  <button type="button" className="icon-btn" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
                  <button type="button" className="icon-btn" title="Move down" disabled={i === d.tasks.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
                  <button type="button" className="icon-btn" title="Remove" disabled={d.tasks.length === 1} onClick={() => setD({ ...d, tasks: d.tasks.filter((_, j) => j !== i) })}><X size={14} /></button>
                </span>
              </div>
            ))}
          </div>
          <button type="button" className="btn mt-2 h-8 text-muted" onClick={() => { const p = d.tasks.at(-1); setD({ ...d, tasks: [...d.tasks, newTask({ start: p?.due ?? p?.start ?? 0, assignees: p?.assignees ?? [] })] }); }}><Plus size={14} />Add a task</button>
        </div>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={pending || !d.name.trim()}>Save template</button></div>
      </form>
    </Modal>
  );
}

function UseTemplate({ t, client, onClose }: { t: ProjectTemplate; client: string | null; onClose: () => void }) {
  const { orderedClients, tz, userMap } = useSession();
  const { run, pending } = useAction();
  const router = useRouter();
  const [clientId, setClientId] = useState(client && orderedClients.some((c) => c.id === client) ? client : "");
  const [name, setName] = useState("");
  const [start, setStart] = useState(todayKey(tz));
  const [tasks, setTasks] = useState(() => t.tasks.map((x) => ({ ...x, assignees: x.assignees.filter((a) => userMap.get(a)?.active), on: true })));
  const picked = useMemo(() => tasks.filter((x) => x.on), [tasks]);
  const c = orderedClients.find((x) => x.id === clientId);
  return (
    <Modal open onClose={onClose} title={t.name} width={640}>
      <form className="flex flex-col gap-5 p-5" onSubmit={async (e) => {
        e.preventDefault();
        const n = await run(() => startProject(t.id, { clientId, name, start, tasks: picked.map(({ on: _, ...x }) => x) }), `${picked.length} ${picked.length === 1 ? "task" : "tasks"} made`);
        if (n) { onClose(); router.push(`/clients/${clientId}`); }
      }}>
        <div className="flex flex-wrap gap-4">
          <div className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Client</span>
            <Popover width={268} trigger={({ toggle }) => <button type="button" className="btn btn-outline h-9" onClick={toggle}>{c ? <ClientChip name={c.name} color={c.color} code={c.code} kind={c.kind} /> : <span className="text-muted">Choose…</span>}</button>}>
              {(close) => <SelectList items={orderedClients.filter((x) => x.status !== "past").map((x) => ({ id: x.id, label: `${x.code ?? ""} ${x.name}`, x }))} value={clientId} render={(i) => <ClientChip name={i.x.name} color={i.x.color} code={i.x.code} kind={i.x.kind} />} onPick={(id) => { close(); setClientId(id); }} />}
            </Popover></div>
          <label className="min-w-[180px] flex-1 text-sm"><span className="mb-1 block text-xs font-medium text-muted">What it's for</span><input className="input h-9" maxLength={60} placeholder="e.g. Blue kurta" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Starts on</span><input type="date" className="input h-9 w-auto" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        </div>
        <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
          {tasks.map((x, i) => (
            <div key={i} className={cx("flex flex-wrap items-center gap-3 px-3 py-2 text-sm", !x.on && "opacity-50")}>
              <label className="flex min-w-[160px] flex-1 items-center gap-2.5"><input type="checkbox" checked={x.on} onChange={(e) => setTasks(tasks.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)))} /><span>{taskTitle(x.title, name)}</span></label>
              <span className="text-xs tabular-nums text-muted">{isValidDay(start) && (x.due === null ? `from ${shortDate(addDays(start, x.start))}` : `${shortDate(addDays(start, x.start))} – ${shortDate(addDays(start, x.due))}`)}</span>
              <PeoplePick value={x.assignees} onChange={(assignees) => setTasks(tasks.map((y, j) => (j === i ? { ...y, assignees } : y)))} />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={pending || !clientId || !picked.length || !isValidDay(start)}>Make {picked.length} {picked.length === 1 ? "task" : "tasks"}</button></div>
      </form>
    </Modal>
  );
}
