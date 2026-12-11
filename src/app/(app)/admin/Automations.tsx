"use client";
import { useState } from "react";
import { Plus, X, Zap } from "lucide-react";
import { cx, Modal, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { deleteAutomation, saveAutomation, toggleAutomation } from "@/app/actions/custom";
import { ACTIONS, WHO, type Automation, type Rule, type Then } from "@/lib/automation";
import { PRIORITIES } from "@/lib/types";
import { relative } from "@/lib/time";
import { Block } from "./WorkSetup";

type Draft = { id?: string; name: string; rule: Rule };

/** The rule as a sentence. */
function useSentence() {
  const { userMap, clientMap, statuses, teamCode } = useSession();
  const st = (id: string) => statuses.find((s) => s.id === id)?.label ?? "a removed status";
  const person = (id: string) => userMap.get(id)?.name ?? "someone";
  const pr = (id: string) => PRIORITIES.find((p) => p.id === id)?.label ?? id;
  return (r: Rule) => {
    const only = [r.only.client && `for ${clientMap.get(r.only.client)?.name ?? "a removed client"}`, r.only.team && `in ${teamCode(r.only.team)}`, r.only.priority && `with ${pr(r.only.priority).toLowerCase()} priority`].filter(Boolean).join(" ");
    const when = r.when.on === "status" ? `moves to ${st(r.when.status)}` : r.when.on === "created" ? "is made" : `is ${r.when.days} ${r.when.days === 1 ? "day" : "days"} overdue`;
    const then = r.then.map((a) => a.do === "assign" ? `add ${person(a.user)}` : a.do === "handover" ? `hand it over to ${person(a.user)}` : a.do === "status" ? `move it to ${st(a.status)}` : a.do === "priority" ? `set priority to ${pr(a.priority)}`
      : a.do === "deadline" ? (a.days ? `set the deadline to ${a.days} ${a.days === 1 ? "day" : "days"} later` : "set the deadline to today") : a.do === "note" ? `set the pending note to “${a.text}”` : `message ${WHO[a.who as keyof typeof WHO]?.toLowerCase() ?? person(a.who)}`);
    return `When a task ${only ? only + " " : ""}${when}, ${then.join(", then ")}.`;
  };
}

export function Automations({ items }: { items: Automation[] }) {
  const { tz, me, statuses } = useSession();
  const { run, pending } = useAction();
  const say = useSentence();
  const [draft, setDraft] = useState<Draft | null>(null);
  const checking = statuses.find((s) => s.id === "checking") ?? statuses[0];
  const blank = (): Draft => ({ name: "", rule: { when: { on: "status", status: checking.id }, only: {}, then: [{ do: "assign", user: me.id }] } });

  return (
    <Block title="Automations" hint="Folio does these by itself. Whatever a rule changes can be undone together with the change that started it.">
      {!items.length && <div className="empty mb-4"><Zap size={22} /><div className="font-medium text-fg">No rules yet</div><div className="text-sm">For example: when a task moves to {checking.label}, add the person who checks it.</div></div>}
      <div className="mb-4 flex flex-col gap-2">
        {items.map((a) => (
          <div key={a.id} className="flex items-start gap-3 rounded-[var(--radius)] border border-line px-4 py-3">
            <input type="checkbox" className="mt-1" aria-label={`${a.name} on`} checked={!!a.active} onChange={(e) => run(() => toggleAutomation(a.id, e.target.checked), e.target.checked ? "Switched on" : "Switched off")} />
            <button className={cx("min-w-0 flex-1 text-left", !a.active && "text-muted")} onClick={() => setDraft({ id: a.id, name: a.name, rule: a.rule })}>
              <span className="block font-medium">{a.name}</span>
              {a.name !== short(say(a.rule)) && <span className="block text-sm text-muted">{say(a.rule)}</span>}
              <span className="mt-0.5 block text-xs text-muted" suppressHydrationWarning>{a.runs ? `Ran ${a.runs} ${a.runs === 1 ? "time" : "times"}, last ${relative(a.last_run_at!, tz)}` : "Hasn't run yet"}</span>
            </button>
            <button className="icon-btn" title="Delete this rule" aria-label={`Delete ${a.name}`} onClick={() => run(() => deleteAutomation(a.id), "Rule deleted")}><X size={15} /></button>
          </div>
        ))}
      </div>
      <button className="btn btn-primary" onClick={() => setDraft(blank())}><Plus size={14} />Add a rule</button>
      {draft && <RuleForm draft={draft} pending={pending} onClose={() => setDraft(null)} say={say}
        onSave={async (d) => { if (await run(() => saveAutomation(d), "Rule saved")) setDraft(null); }} />}
    </Block>
  );
}

/** The sentence as a name, when the person didn't give one. */
const short = (s: string) => { const t = s.replace(/\.$/, ""); return t.length <= 78 ? t : t.slice(0, t.lastIndexOf(" ", 76)) + "…"; };

function RuleForm({ draft, pending, onClose, onSave, say }: { draft: Draft; pending: boolean; onClose: () => void; onSave: (d: Draft) => void; say: (r: Rule) => string }) {
  const { statuses, orderedClients, allTeams, teamList, users, me } = useSession();
  const [name, setName] = useState(draft.name);
  const [rule, setRule] = useState(draft.rule);
  const { when, only, then } = rule;
  const set = (p: Partial<Rule>) => setRule({ ...rule, ...p });
  const action = (i: number, a: Then) => set({ then: then.map((x, j) => (j === i ? a : x)) });
  const start = (d: Then["do"]): Then => d === "assign" || d === "handover" ? { do: d, user: me.id } : d === "status" ? { do: d, status: statuses.find((s) => when.on !== "status" || s.id !== when.status)!.id } : d === "priority" ? { do: d, priority: "high" }
    : d === "deadline" ? { do: d, days: 1 } : d === "note" ? { do: d, text: "" } : { do: d, who: "assignees", text: "" };
  const active = users.filter((u) => u.active);
  const sel = "input h-9 w-auto max-w-full";

  return (
    <Modal open onClose={onClose} title={draft.id ? "Change rule" : "New rule"} width={620}>
      <form className="flex flex-col gap-5 p-5" onSubmit={(e) => { e.preventDefault(); onSave({ ...draft, name: name.trim() || short(say(rule)), rule }); }}>
        <section>
          <div className="mb-1.5 text-xs font-medium text-muted">When a task</div>
          <div className="flex flex-wrap items-center gap-2">
            <select className={sel} aria-label="What starts it" value={when.on} onChange={(e) => { const on = e.target.value; set({ when: on === "created" ? { on } : on === "overdue" ? { on, days: 1 } : { on: "status", status: statuses[0].id } }); }}>
              <option value="status">moves to</option><option value="created">is made</option><option value="overdue">is overdue by</option>
            </select>
            {when.on === "status" && <select className={sel} aria-label="Status" value={when.status} onChange={(e) => set({ when: { on: "status", status: e.target.value } })}>{statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
            {when.on === "overdue" && <><input type="number" min={1} max={60} className="input h-9 w-20" aria-label="Days" value={when.days} onChange={(e) => set({ when: { on: "overdue", days: Number(e.target.value) } })} /><span className="text-sm">{when.days === 1 ? "day" : "days"}</span></>}
          </div>
          {when.on === "overdue" && <p className="mt-1.5 text-xs text-muted">Runs once for each deadline a task misses from now on. Tasks that are already this late are left alone.</p>}
        </section>
        <section>
          <div className="mb-1.5 text-xs font-medium text-muted">Only if</div>
          <div className="flex flex-wrap gap-2">
            <select className={sel} aria-label="Client" value={only.client ?? ""} onChange={(e) => set({ only: { ...only, client: e.target.value || undefined } })}><option value="">Any client</option>{orderedClients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            {(teamList.length > 1 || only.team) && <select className={sel} aria-label="Team" value={only.team ?? ""} onChange={(e) => set({ only: { ...only, team: e.target.value || undefined } })}><option value="">Any team</option>{allTeams.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select>}
            <select className={sel} aria-label="Priority" value={only.priority ?? ""} onChange={(e) => set({ only: { ...only, priority: e.target.value || undefined } })}><option value="">Any priority</option>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </div>
        </section>
        <section>
          <div className="mb-1.5 text-xs font-medium text-muted">Then</div>
          <div className="flex flex-col gap-2">
            {then.map((a, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <select className={sel} aria-label="What to do" value={a.do} onChange={(e) => action(i, start(e.target.value as Then["do"]))}>{ACTIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
                {(a.do === "assign" || a.do === "handover") && <select className={sel} aria-label="Person" value={a.user} onChange={(e) => action(i, { ...a, user: e.target.value })}>{active.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}{!active.some((u) => u.id === a.user) && <option value={a.user}>Someone who left</option>}</select>}
                {a.do === "status" && <select className={sel} aria-label="Status" value={a.status} onChange={(e) => action(i, { ...a, status: e.target.value })}>{statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>}
                {a.do === "priority" && <select className={sel} aria-label="Priority" value={a.priority} onChange={(e) => action(i, { ...a, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
                {a.do === "deadline" && <><input type="number" min={0} max={365} className="input h-9 w-20" aria-label="Days" value={a.days} onChange={(e) => action(i, { ...a, days: Number(e.target.value) })} /><span className="text-sm">days from then</span></>}
                {a.do === "note" && <input className="input h-9 min-w-[200px] flex-1" aria-label="Note" placeholder="e.g. Waiting for review (empty clears it)" value={a.text} onChange={(e) => action(i, { ...a, text: e.target.value })} />}
                {a.do === "tell" && <>
                  <select className={sel} aria-label="Who" value={a.who} onChange={(e) => action(i, { ...a, who: e.target.value })}>{Object.entries(WHO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}{active.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
                  <input className="input h-9 min-w-[200px] flex-1" aria-label="Message" placeholder="Message ({task} is the task's name)" value={a.text} onChange={(e) => action(i, { ...a, text: e.target.value })} /></>}
                {then.length > 1 && <button type="button" className="icon-btn" title="Remove" onClick={() => set({ then: then.filter((_, j) => j !== i) })}><X size={14} /></button>}
              </div>
            ))}
          </div>
          {then.length < 8 && <button type="button" className="btn mt-2 h-8 text-muted" onClick={() => set({ then: [...then, start("tell")] })}><Plus size={14} />Also do something else</button>}
        </section>
        <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">Name</span><input className="input h-9" maxLength={80} placeholder={say(rule)} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <p className="rounded-[var(--radius)] bg-subtle px-3 py-2 text-sm">{say(rule)}</p>
        <p className="-mt-3 text-xs text-muted">What one rule changes doesn't start another rule. Personal to-dos are never touched.</p>
        <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={pending}>Save rule</button></div>
      </form>
    </Modal>
  );
}
