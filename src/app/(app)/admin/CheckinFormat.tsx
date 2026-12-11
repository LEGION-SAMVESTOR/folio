"use client";
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { cx, useAction } from "@/components/ui";
import { saveCheckinFormat } from "@/app/actions/checkins";
import { DEFAULT_FORMAT, type CheckinFormatDef, type GroupBy } from "@/lib/checkinformat";
import { byPersonCheckin, dailyCheckin, weeklyCheckin, type CheckinTask, type ClientLite, type StatusDef } from "@/lib/workcfg";
import { Block } from "./WorkSetup";

const CL = (code: string, kind = "client"): ClientLite => ({ id: code, name: code === "ADD" ? "Additional" : code === "ZW" ? "Zariya World" : "Razzai World", code, kind, sort_order: 100 });
const CLIENTS = [CL("ZW"), CL("RW"), CL("ADD", "internal")];

/** Made-up tasks for the preview, using whatever statuses are ticked. */
function sample(day: string, statuses: StatusDef[]): CheckinTask[] {
  const t = (title: string, client: ClientLite, status: string, pending: string, who: string[]): CheckinTask => ({
    title, client, status, pending, assignees: who, images: null, kind: "task", start_date: "2026-01-01",
    done_date: statuses.find((s) => s.id === status)?.setsDoneDate ? day : null,
  });
  return [
    t("Homepage banner", CLIENTS[0], "done", "", ["a"]), t("Size chart popup", CLIENTS[0], "in_progress", "", ["b"]),
    t("Product page speed", CLIENTS[1], "in_progress", "waiting for images", ["a", "b"]), t("Cart drawer", CLIENTS[1], "preview_sent", "", ["b"]),
    t("Wishlist page", CLIENTS[1], "checking", "", ["a"]), t("Footer links", CLIENTS[0], "hold", "client to confirm", ["a"]), t("Office laptop setup", CLIENTS[2], "in_progress", "", ["b"]),
  ];
}
const NAMES = new Map([["a", "Asha"], ["b", "Bilal"]]);

const PARTS: [string, string][] = [["{task}", "task name"], ["{update}", "what's happening (the status, or the pending note)"], ["{status}", "status"], ["{note}", "pending note"], ["{client}", "client code"], ["{clientname}", "client name"], ["{people}", "who's on it"], ["{done}", "done date"], ["{start}", "start date"]];

export function CheckinFormat({ initial, statuses, bullet, today }: { initial: CheckinFormatDef; statuses: StatusDef[]; bullet: string; today: string }) {
  const { run, pending } = useAction();
  const [f, setF] = useState(initial);
  const [inDaily, setInDaily] = useState<Record<string, boolean>>(Object.fromEntries(statuses.map((s) => [s.id, s.inDaily])));
  const [tab, setTab] = useState<"daily" | "person" | "weekly">("daily");
  const st = statuses.map((s) => ({ ...s, inDaily: inDaily[s.id] }));
  const changed = JSON.stringify(f) !== JSON.stringify(initial) || statuses.some((s) => s.inDaily !== inDaily[s.id]);
  const daily = (p: Partial<CheckinFormatDef["daily"]>) => setF({ ...f, daily: { ...f.daily, ...p } });
  const person = (p: Partial<CheckinFormatDef["person"]>) => setF({ ...f, person: { ...f.person, ...p } });
  const weekly = (p: Partial<CheckinFormatDef["weekly"]>) => setF({ ...f, weekly: { ...f.weekly, ...p } });
  const opts = { day: today, tasks: sample(today, st), statuses: st, clients: CLIENTS, codeOrder: ["ZW", "RW"], format: f, names: NAMES };
  const preview = tab === "daily" ? dailyCheckin({ ...opts, bullet }) : tab === "person" ? byPersonCheckin(opts) : weeklyCheckin(opts);

  return (
    <div className="grid items-start grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-5">
        <Block title="Wording" hint="The fixed text and what goes on each line. Anything in curly brackets is filled in for you.">
          <div className="seg mb-4">
            {([["daily", "By client"], ["person", "By person"], ["weekly", "Weekly"]] as const).map(([id, l]) => <button key={id} data-on={tab === id} onClick={() => setTab(id)}>{l}</button>)}
          </div>
          <div className="flex flex-col gap-3">
            {tab === "daily" && <>
              <Text label="Title" hint="{date}" value={f.daily.title} onChange={(title) => daily({ title })} />
              <Text label="Each task" line value={f.daily.line} onChange={(line) => daily({ line })} />
              <label className="flex flex-wrap items-center gap-2 text-sm"><span className="w-32 text-muted">Group tasks by</span>
                <select className="input h-8 w-auto" value={f.daily.groupBy} onChange={(e) => daily({ groupBy: e.target.value as GroupBy })}>
                  <option value="client">Client</option><option value="person">Person</option><option value="status">Status</option><option value="none">One plain list</option>
                </select></label>
              {f.daily.groupBy === "client" && <>
                <Text label="Other work heading" value={f.daily.extra} onChange={(extra) => daily({ extra })} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.daily.emptyClients} onChange={(e) => daily({ emptyClients: e.target.checked })} />Show a client's heading even when it has nothing that day</label>
              </>}
            </>}
            {tab === "person" && <>
              <Text label="Title" hint="{date}" value={f.person.title} placeholder="No title" onChange={(title) => person({ title })} />
              <Text label="Person heading" hint="{name}" value={f.person.heading} onChange={(heading) => person({ heading })} />
              <Text label="Each task" line value={f.person.line} onChange={(line) => person({ line })} />
            </>}
            {tab === "weekly" && <>
              <Text label="Title" hint="{from} {date}" value={f.weekly.title} onChange={(title) => weekly({ title })} />
              <label className="flex items-center gap-2 text-sm"><span className="w-32 text-muted">Days covered</span><input type="number" min={1} max={31} className="input h-8 w-20" value={f.weekly.days} onChange={(e) => weekly({ days: Number(e.target.value) })} /></label>
              <Text label="Done heading" value={f.weekly.doneHeading} onChange={(doneHeading) => weekly({ doneHeading })} />
              <Text label="Each done task" line value={f.weekly.doneLine} onChange={(doneLine) => weekly({ doneLine })} />
              <Text label="Pending heading" value={f.weekly.pendingHeading} onChange={(pendingHeading) => weekly({ pendingHeading })} />
              <Text label="Each pending task" line value={f.weekly.pendingLine} onChange={(pendingLine) => weekly({ pendingLine })} />
            </>}
          </div>
          <details className="mt-4 text-sm text-muted">
            <summary className="cursor-pointer">What you can use in a task line</summary>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">{PARTS.map(([k, v]) => <div key={k} className="contents"><dt><code>{k}</code></dt><dd>{v}</dd></div>)}</dl>
            <p className="mt-2">Put double square brackets around a part to leave it out when it's empty: <code>{"[[ - {note}]]"}</code></p>
          </details>
        </Block>

        <Block title="Which statuses appear" hint="Ticked statuses are listed in the daily check-in. Leave the wording empty to use the status name.">
          <div className="flex flex-col divide-y divide-[var(--border)] rounded-[var(--radius)] border border-line">
            {statuses.filter((s) => !["paused", "cancelled"].includes(s.id)).map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" checked={inDaily[s.id]} onChange={(e) => setInDaily({ ...inDaily, [s.id]: e.target.checked })} /><span className="truncate">{s.label}</span></label>
                <input className="input h-7 w-40" aria-label={`Wording for ${s.label}`} placeholder={s.label} value={f.say[s.id] ?? ""} onChange={(e) => { const say = { ...f.say }; if (e.target.value) say[s.id] = e.target.value; else delete say[s.id]; setF({ ...f, say }); }} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Done, Preview Sent and Message Sent show only on the day they happened. Paused and Cancelled never appear.</p>
        </Block>

        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!changed || pending} onClick={() => run(() => saveCheckinFormat(f, inDaily), "Check-in format saved")}>Save format</button>
          <button className="btn" disabled={!changed} onClick={() => { setF(initial); setInDaily(Object.fromEntries(statuses.map((s) => [s.id, s.inDaily]))); }}>Cancel</button>
          <button className="btn ml-auto" onClick={() => setF(DEFAULT_FORMAT)} title="Same as the old sheet. Nothing is saved until you press Save."><RotateCcw size={14} />Original wording</button>
        </div>
      </div>

      <section className="card sticky top-4 p-4">
        <h3 className="mb-2 text-sm font-semibold">Preview <span className="font-normal text-muted">with made-up tasks</span></h3>
        <pre className={cx("max-h-[70vh] overflow-auto whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed")}>{preview || "Nothing to show"}</pre>
      </section>
    </div>
  );
}

function Text({ label, value, onChange, hint, line, placeholder }: { label: string; value: string; onChange: (v: string) => void; hint?: string; line?: boolean; placeholder?: string }) {
  const bad = line && !value.includes("{task}");
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-32 shrink-0 text-muted">{label}</span>
      <input className="input h-8 min-w-[180px] flex-1" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint && <code className="text-xs text-faint">{hint}</code>}
      {bad && <span className="w-full pl-[136px] text-xs text-danger max-sm:pl-0">Include {"{task}"}, or the original wording is used.</span>}
    </label>
  );
}
