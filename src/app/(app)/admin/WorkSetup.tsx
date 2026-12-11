"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw, X } from "lucide-react";
import { cx, useAction } from "@/components/ui";
import { resetStatuses, saveStatuses, saveTeams, setCodeOrder, setWorkOptions } from "@/app/actions/checkins";
import { createClient, updateClient } from "@/app/actions/work";
import type { StatusDef, TeamDef } from "@/lib/workcfg";

export type WorkSetupProps = {
  statuses: StatusDef[]; codeOrder: string[]; timeTracking: boolean; bullet: string; teams: string[]; allTeams: TeamDef[]; conversions: boolean; review: { time: string | null; days: number[] };
  workspaces: { id: string; name: string; code: string | null; color: string; sort_order: number; status: string }[];
  clientCodes: string[];
};

export function Block({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h3 className="text-[length:var(--text-lg)] font-semibold">{title}</h3>
      {hint && <p className="mb-4 mt-0.5 text-sm text-muted">{hint}</p>}
      {children}
    </section>
  );
}

export function WorkSetup(p: WorkSetupProps) {
  const { run, pending } = useAction();
  return (
    <div className="flex flex-col gap-5">
      <Block title="General">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" defaultChecked={p.timeTracking} onChange={(e) => run(() => setWorkOptions({ timeTracking: e.target.checked }), "Saved")} />
          Time tracking — show “time spent” on entries and hour totals everywhere (off by default)
        </label>
        <label className="mt-3 flex items-center gap-2 text-sm">
          Check-in bullet
          <select className="input h-8 w-auto" defaultValue={p.bullet === "" ? "" : p.bullet.trim() === "-" ? "-" : "•"} onChange={(e) => run(() => setWorkOptions({ bullet: e.target.value }), "Saved")}>
            <option value="•">• bullet</option><option value="-">- dash</option><option value="">none</option>
          </select>
        </label>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" defaultChecked={p.conversions} onChange={(e) => run(() => setWorkOptions({ conversions: e.target.checked }), "Saved")} />
          Conversion log — the daily conversion numbers on Check-ins and the “Conversion” block in the SD check-in (off by default)
        </label>
      </Block>
      <Review initial={p.review} />
      <Teams key={p.allTeams.map((t) => t.id + t.code + t.name).join("|")} list={p.allTeams} initial={p.teams} />
      <CodeOrder initial={p.codeOrder} known={p.clientCodes} />
      <Workspaces items={p.workspaces} />
      <Statuses key={p.allTeams.map((t) => t.id).join("|")} initial={p.statuses} teams={p.allTeams} />
      <SheetImport />
      {pending && <span className="sr-only">Saving…</span>}
    </div>
  );
}

function Review({ initial }: { initial: WorkSetupProps["review"] }) {
  const { run } = useAction();
  const [time, setTime] = useState(initial.time ?? "off");
  const [days, setDays] = useState(initial.days);
  const saveTime = (v: string) => { setTime(v); if (v) run(() => setWorkOptions({ reviewTime: v }), v === "off" ? "Review switched off" : "Review time saved for everyone"); };
  const preset = (v: string, l: string) => <button type="button" className={cx("btn h-9 border border-line", time === v && "bg-active font-medium")} aria-pressed={time === v} onClick={() => saveTime(v)}>{l}</button>;
  return (
    <Block title="Check-in review" hint="At this time Folio asks everyone to confirm their tasks before the check-in goes out. It applies to the whole team.">
      <div className="flex flex-wrap items-center gap-2">
        {preset("16:30", "4:30 PM")}{preset("17:00", "5:00 PM")}{preset("off", "Off")}
        <label className="ml-2 flex items-center gap-2 text-sm text-muted">Another time <input type="time" className="input h-9 w-auto" value={time === "off" ? "" : time} onChange={(e) => e.target.value && setTime(e.target.value)} onBlur={(e) => e.target.value && e.target.value !== initial.time && saveTime(e.target.value)} /></label>
      </div>
      {time !== "off" && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5 text-sm"><span className="mr-1 text-muted">On</span>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((l, i) => {
            const d = (i + 1) % 7, on = days.includes(d);
            return <button key={l} type="button" aria-pressed={on} className={cx("btn h-8 border border-line", on ? "bg-active font-medium" : "text-faint")} onClick={() => { const n = on ? days.filter((x) => x !== d) : [...days, d]; setDays(n); run(() => setWorkOptions({ reviewDays: n }), "Saved"); }}>{l}</button>;
          })}
        </div>
      )}
    </Block>
  );
}

function CodeOrder({ initial, known }: { initial: string[]; known: string[] }) {
  const { run } = useAction();
  const [list, setList] = useState(initial);
  const [add, setAdd] = useState("");
  const extra = known.filter((k) => !list.includes(k));
  const save = (l: string[]) => { setList(l); run(() => setCodeOrder(l), "Order saved"); };
  const move = (i: number, d: number) => { const l = [...list]; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; save(l); };
  return (
    <Block title="Client order" hint="Check-ins, task lists and summaries list clients in this order. Clients not listed come next (A–Z), then internal workspaces, then Additional.">
      <div className="flex flex-wrap items-center gap-2">
        {list.map((c, i) => (
          <span key={c} className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-line bg-subtle py-1 pl-2.5 pr-1 text-sm font-semibold">
            <span className="mr-1 text-xs font-normal text-faint">{i + 1}</span>{c}
            <button className="icon-btn h-5 w-5" title="Earlier" onClick={() => move(i, -1)}><ArrowUp size={12} /></button>
            <button className="icon-btn h-5 w-5" title="Later" onClick={() => move(i, 1)}><ArrowDown size={12} /></button>
            <button className="icon-btn h-5 w-5" title="Remove" onClick={() => save(list.filter((x) => x !== c))}><X size={12} /></button>
          </span>
        ))}
        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const c = add.trim().toUpperCase(); if (c && !list.includes(c)) save([...list, c]); setAdd(""); }}>
          <input className="input h-8 w-24 uppercase" placeholder="Code" list="folio-codes" value={add} onChange={(e) => setAdd(e.target.value)} />
          <datalist id="folio-codes">{extra.map((c) => <option key={c} value={c} />)}</datalist>
          <button className="btn btn-outline h-8"><Plus size={14} />Add</button>
        </form>
      </div>
    </Block>
  );
}

function Workspaces({ items }: { items: WorkSetupProps["workspaces"] }) {
  const { run } = useAction();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  return (
    <Block title="Internal workspaces" hint="Work that isn't for a client (Additional, R&D, Office…). They behave like clients with an “internal” badge and appear last in check-ins, under “Additional tasks”.">
      <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
        {items.map((w) => (
          <div key={w.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <span className="h-3 w-3 rounded-sm" style={{ background: w.color }} />
            <input className="min-w-0 flex-1 bg-transparent font-medium outline-none" defaultValue={w.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== w.name && run(() => updateClient(w.id, { name: e.target.value.trim() }))} />
            <input className="input h-7 w-20 uppercase" defaultValue={w.code ?? ""} placeholder="Code"
              onBlur={(e) => e.target.value.trim().toUpperCase() !== (w.code ?? "") && run(() => updateClient(w.id, { code: e.target.value.trim().toUpperCase() }))} />
            <button className="btn h-7 text-xs" onClick={() => run(() => updateClient(w.id, { status: w.status === "active" ? "past" : "active" }))}>{w.status === "active" ? "Archive" : "Restore"}</button>
          </div>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => createClient({ name, code, kind: "internal" }), "Workspace added")) { setName(""); setCode(""); } }}>
        <input className="input h-8 flex-1" placeholder="New workspace, e.g. Hiring" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input h-8 w-24 uppercase" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn btn-primary h-8" disabled={!name.trim()}><Plus size={14} />Add</button>
      </form>
    </Block>
  );
}

function Statuses({ initial, teams }: { initial: StatusDef[]; teams: TeamDef[] }) {
  const TEAM_COLS = [...teams.map((t) => t.id), "*"];
  const { run, pending } = useAction();
  const [list, setList] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const set = (id: string, patch: Partial<StatusDef>) => { setList((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s))); setDirty(true); };
  const toggleTeam = (s: StatusDef, t: StatusDef["teams"][number]) => set(s.id, { teams: s.teams.includes(t) ? s.teams.filter((x) => x !== t) : [...s.teams, t] });
  return (
    <Block title="Statuses" hint="Rename statuses, pick their colour, which teams use them, and how they behave. “In daily check-in”: listed every day (done-date statuses only on their day). “Sets done date” stamps today's date when a task moves into it and clears it when it moves out. “Removes deadline” clears the deadline (waiting on the client); “Asks for deadline” pops up a date picker when a task without one moves in.">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-medium">Label</th><th className="px-2 font-medium">Colour</th><th className="px-2 font-medium">Counts as</th>
              {TEAM_COLS.map((t) => <th key={t} className="px-2 text-center font-medium">{t === "*" ? "No team" : teams.find((x) => x.id === t)?.code}</th>)}
              <th className="px-2 text-center font-medium">In daily check-in</th><th className="px-2 text-center font-medium">Sets done date</th><th className="px-2 text-center font-medium">Removes deadline</th><th className="px-2 text-center font-medium">Asks for deadline</th><th className="px-2 text-center font-medium">Hidden</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <td className="py-1.5 pr-3"><input className="input h-7" value={s.label} onChange={(e) => set(s.id, { label: e.target.value })} /></td>
                <td className="px-2"><input type="color" className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent" value={s.color} onChange={(e) => set(s.id, { color: e.target.value })} /></td>
                <td className="px-2">
                  <select className="input h-7 w-auto" value={s.kind} onChange={(e) => set(s.id, { kind: e.target.value as StatusDef["kind"] })}>
                    <option value="open">Open</option><option value="done">Done</option><option value="cancelled">Cancelled</option>
                  </select>
                </td>
                {TEAM_COLS.map((t) => <td key={t} className="px-2 text-center"><input type="checkbox" checked={s.teams.includes(t)} onChange={() => toggleTeam(s, t)} /></td>)}
                <td className="px-2 text-center"><input type="checkbox" checked={s.inDaily} disabled={s.id === "paused" || s.id === "cancelled"} title={s.id === "paused" || s.id === "cancelled" ? "Never in check-ins" : ""} onChange={(e) => set(s.id, { inDaily: e.target.checked })} /></td>
                <td className="px-2 text-center"><input type="checkbox" checked={s.setsDoneDate} onChange={(e) => set(s.id, { setsDoneDate: e.target.checked })} /></td>
                <td className="px-2 text-center"><input type="checkbox" checked={!!s.clearsDeadline} onChange={(e) => set(s.id, { clearsDeadline: e.target.checked })} /></td>
                <td className="px-2 text-center"><input type="checkbox" checked={!!s.asksDeadline} onChange={(e) => set(s.id, { asksDeadline: e.target.checked })} /></td>
                <td className="px-2 text-center"><input type="checkbox" checked={s.hidden} onChange={(e) => set(s.id, { hidden: e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex gap-2">
        <button className={cx("btn btn-primary h-8")} disabled={!dirty || pending} onClick={async () => { if ((await run(() => saveStatuses(list), "Statuses saved")) !== undefined) setDirty(false); }}>Save statuses</button>
        <button className="btn h-8" onClick={() => confirm("Reset every status to the built-in defaults?") && run(() => resetStatuses(), "Reset").then(() => location.reload())}><RotateCcw size={14} />Reset to defaults</button>
      </div>
    </Block>
  );
}

type Summary = { tasks: number; skipped: number; archives: number; daily: number; newPeople: string[]; newClients: string[]; warnings: string[] };

export function SheetImport() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Summary | null>(null);
  const [done, setDone] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function send(dry: boolean) {
    if (!file) return;
    setBusy(true); setErr("");
    const fd = new FormData(); fd.append("file", file);
    const res = await fetch(`/api/import/sheet${dry ? "?dry=1" : ""}`, { method: "POST", body: fd });
    setBusy(false);
    if (!res.ok) { setErr(await res.text()); return; }
    const s = (await res.json()) as Summary;
    if (dry) setPreview(s); else { setDone(s); setPreview(null); }
  }
  const S = ({ s }: { s: Summary }) => (
    <ul className="mt-2 list-disc pl-5 text-sm">
      <li><b>{s.tasks}</b> tasks{s.skipped ? <> ({s.skipped} already here, skipped)</> : null}</li>
      <li><b>{s.archives}</b> archived check-ins from the Master Sheet</li>
      <li><b>{s.daily}</b> daily tasks</li>
      {s.newPeople.length > 0 && <li>New people: {s.newPeople.join(", ")}</li>}
      {s.newClients.length > 0 && <li>New clients: {s.newClients.join(", ")} (rename them on the Clients page)</li>}
      {s.warnings.map((w) => <li key={w} className="text-[var(--warning)]">{w}</li>)}
    </ul>
  );
  return (
    <Block title="Import the WORK STATUS sheet" hint="One-time move from Google Sheets. In the sheet, choose File → Download → Microsoft Excel (.xlsx), then pick that file here. The sheet itself is never changed. Running it again skips tasks that are already here.">
      <div className="flex flex-wrap items-center gap-2">
        <input type="file" accept=".xlsx" className="text-sm" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setDone(null); setErr(""); }} />
        <button className="btn btn-outline h-8" disabled={!file || busy} onClick={() => send(true)}>{busy && !preview ? "Reading…" : "Preview"}</button>
        {preview && <button className="btn btn-primary h-8" disabled={busy} onClick={() => send(false)}>{busy ? "Importing…" : "Import now"}</button>}
      </div>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      {preview && <div className="mt-3 rounded-[var(--radius)] bg-subtle p-3 text-sm"><b>Will import:</b><S s={preview} /></div>}
      {done && <div className="mt-3 rounded-[var(--radius)] bg-accent-soft p-3 text-sm"><b>Imported.</b><S s={done} /></div>}
    </Block>
  );
}

function Teams({ list, initial }: { list: TeamDef[]; initial: string[] }) {
  const { run, pending } = useAction();
  const [on, setOn] = useState(initial);
  const [rows, setRows] = useState<{ id?: string; code: string; name: string }[]>(list);
  const dirty = JSON.stringify(rows) !== JSON.stringify(list);
  const set = (i: number, patch: Partial<TeamDef>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const flip = (id: string) => {
    const next = on.includes(id) ? on.filter((x) => x !== id) : list.map((t) => t.id).filter((x) => x === id || on.includes(x));
    if (!next.length) return;
    setOn(next);
    run(() => setWorkOptions({ teams: next }), "Teams saved");
  };
  return (
    <Block title="Teams" hint="Only teams that are on appear in check-ins, task forms, filters and the people list. Switching one off hides it and keeps its tasks. Renaming a team renames it everywhere.">
      <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
        {rows.map((t, i) => (
          <div key={t.id ?? `new-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
            {t.id ? (
              <label className="flex w-12 items-center gap-1.5 text-muted" title={on.length === 1 && on.includes(t.id) ? "At least one team stays on" : ""}>
                <input type="checkbox" aria-label={`${t.code} on`} checked={on.includes(t.id)} disabled={on.length === 1 && on.includes(t.id)} onChange={() => flip(t.id!)} />On
              </label>
            ) : <span className="w-12 text-xs text-faint">New</span>}
            <input className="input h-8 w-20 font-semibold uppercase" aria-label="Team code" placeholder="Code" maxLength={8} value={t.code} onChange={(e) => set(i, { code: e.target.value })} />
            <input className="input h-8 min-w-0 flex-1" aria-label="Team name" placeholder="Team name" value={t.name} onChange={(e) => set(i, { name: e.target.value })} />
            <button className="icon-btn" title="Remove this team (only if nothing uses it)" aria-label={`Remove ${t.code || "team"}`} disabled={rows.length === 1} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}><X size={14} /></button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-outline h-8" onClick={() => setRows((r) => [...r, { code: "", name: "" }])}><Plus size={14} />Add a team</button>
        {dirty && <><button className="btn btn-primary h-8" disabled={pending} onClick={() => run(() => saveTeams(rows), "Teams saved")}>Save teams</button><button className="btn h-8" onClick={() => setRows(list)}>Cancel</button></>}
      </div>
    </Block>
  );
}
