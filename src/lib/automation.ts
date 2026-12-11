// Automation rules (Admin → Automations). Shared with the browser.
export type When = { on: "status"; status: string } | { on: "created" } | { on: "overdue"; days: number };
export type Only = { client?: string; team?: string; priority?: string };
export type Then =
  | { do: "assign"; user: string } | { do: "handover"; user: string } | { do: "status"; status: string } | { do: "priority"; priority: string }
  | { do: "deadline"; days: number } | { do: "note"; text: string } | { do: "tell"; who: string; text: string };
export type Rule = { when: When; only: Only; then: Then[] };
export type Automation = { id: string; name: string; active: number; rule: Rule; runs: number; last_run_at: number | null };

export const ACTIONS: { id: Then["do"]; label: string }[] = [
  { id: "assign", label: "Add a person" }, { id: "handover", label: "Hand it over to one person" }, { id: "status", label: "Move it to a status" }, { id: "priority", label: "Set the priority" },
  { id: "deadline", label: "Set the deadline" }, { id: "note", label: "Set the pending note" }, { id: "tell", label: "Send a message" },
];
/** Who a message goes to, besides one person by id. */
export const WHO = { assignees: "Everyone on the task", creator: "Whoever made the task", admins: "Admins" } as const;

/** Does this rule apply to this event on this task? */
export function matches(rule: Rule, ev: { on: When["on"]; status?: string }, t: { client_id: string; team: string | null; priority: string }): boolean {
  const { when, only } = rule;
  if (when.on !== ev.on) return false;
  if (when.on === "status" && when.status !== ev.status) return false;
  if (only.client && only.client !== t.client_id) return false;
  if (only.team && only.team !== t.team) return false;
  return !only.priority || only.priority === t.priority;
}

export function cleanRule(v: unknown): Rule {
  const x = (v ?? {}) as any;
  const s = (a: unknown, n = 200) => (typeof a === "string" ? a.trim().slice(0, n) : "");
  const num = (a: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(a) || 0)));
  const on = x.when?.on;
  const when: When = on === "created" ? { on } : on === "overdue" ? { on, days: num(x.when.days, 1, 60) } : { on: "status", status: s(x.when?.status, 40) };
  if (when.on === "status" && !when.status) throw new Error("Pick the status that starts this rule");
  const only: Only = {};
  for (const k of ["client", "team", "priority"] as const) if (s(x.only?.[k], 60)) only[k] = s(x.only[k], 60);
  const then: Then[] = [];
  for (const a of Array.isArray(x.then) ? x.then.slice(0, 8) : []) {
    if (a.do === "assign" || a.do === "handover") { if (!s(a.user)) throw new Error("Pick a person"); then.push({ do: a.do, user: s(a.user, 60) }); }
    else if (a.do === "status") { if (!s(a.status)) throw new Error("Pick a status to move it to"); then.push({ do: "status", status: s(a.status, 40) }); }
    else if (a.do === "priority") { if (!["low", "medium", "high", "urgent"].includes(a.priority)) throw new Error("Pick a priority"); then.push({ do: "priority", priority: a.priority }); }
    else if (a.do === "deadline") then.push({ do: "deadline", days: num(a.days, 0, 365) });
    else if (a.do === "note") then.push({ do: "note", text: s(a.text, 500) });
    else if (a.do === "tell") { if (!s(a.who)) throw new Error("Pick who to message"); then.push({ do: "tell", who: s(a.who, 60), text: s(a.text, 300) }); }
  }
  if (!then.length) throw new Error("Add at least one thing for the rule to do");
  if (when.on === "status" && then.some((a) => a.do === "status" && a.status === when.status)) throw new Error("The task is already in that status");
  return { when, only, then };
}
