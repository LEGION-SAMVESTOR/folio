// Runs the automation rules. What a rule changes goes into the same undo step as the change that started it.
// A rule's own changes never start another rule, so rules can't go round in circles.
import { all, get, now, run } from "../db";
import { TIMEZONE } from "../config";
import { addDays, todayKey } from "../time";
import { taskAssignees } from "../access";
import { logActivity, notify } from "../activity";
import { inGroup, record } from "../changes";
import { reportProblem } from "../health";
import { doneDateFor, statusDef, statusesFor } from "../workcfg";
import { matches, type Automation, type Rule, type Then } from "../automation";
import { loadStatuses } from "./workconf";
import type { Task } from "../types";

type Row = Omit<Automation, "rule"> & { rule: string };

export function automations(): Automation[] {
  return all<Row>("SELECT id, name, active, rule, runs, last_run_at FROM automations ORDER BY created_at").flatMap((r) => {
    try { return [{ ...r, rule: JSON.parse(r.rule) as Rule }]; } catch { return []; }
  });
}

/** Called after a task was made or moved. A rule that fails is written down, and never blocks the person's own change. */
export function runRules(events: { on: "status" | "created"; status?: string }[], taskId: string, actorId: string) {
  const rules = automations().filter((a) => a.active);
  if (!rules.length) return;
  const t = get<Task>("SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL", taskId);
  if (!t || t.kind === "personal") return;
  for (const a of rules) if (events.some((ev) => matches(a.rule, ev, t))) apply(a, taskId, actorId);
}

function apply(a: Automation, taskId: string, actorId: string) {
  try {
    for (const x of a.rule.then) act(a, x, taskId, actorId);
    run("UPDATE automations SET runs = runs + 1, last_run_at = ? WHERE id = ?", now(), a.id);
  } catch (e) {
    reportProblem("automation", `The rule “${a.name}” couldn't finish: ${(e as Error).message}`);
  }
}

function act(a: Automation, x: Then, taskId: string, actorId: string) {
  const t = get<Task>("SELECT * FROM tasks WHERE id = ?", taskId)!;
  const people = taskAssignees(taskId);
  const set = (col: keyof Task, v: any) => {
    if (t[col] === v) return false;
    run(`UPDATE tasks SET ${col} = ?, updated_at = ? WHERE id = ?`, v, now(), taskId);
    record(actorId, "task", taskId, col, t[col], v);
    return true;
  };
  const log = (action: string, meta: Record<string, unknown>) => logActivity(actorId, action, { taskId, clientId: t.client_id, summary: t.title, meta: { ...meta, rule: a.name } });

  if (x.do === "assign" || x.do === "handover") {
    if (!get("SELECT 1 FROM users WHERE id = ? AND active = 1", x.user)) throw new Error("the person it names is no longer active");
    const next = x.do === "handover" ? [x.user] : [...new Set([...people, x.user])];
    if (JSON.stringify([...next].sort()) === JSON.stringify([...people].sort())) return;
    run("DELETE FROM task_assignees WHERE task_id = ?", taskId);
    for (const u of next) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", taskId, u);
    record(actorId, "task", taskId, "assignees", [...people].sort(), [...next].sort());
    const added = next.filter((u) => !people.includes(u));
    log("task.assigned", { added, removed: people.filter((u) => !next.includes(u)) });
    notify(added, null, { kind: "rule", targetType: "task", targetId: taskId, title: `You were added to “${t.title}”`, body: `By the rule “${a.name}”` });
  } else if (x.do === "status") {
    const statuses = loadStatuses();
    if (!statusesFor(statuses, t.team).some((s) => s.id === x.status)) throw new Error("the task's team doesn't use that status");
    if (!set("status", x.status)) return;
    const d = statusDef(statuses, x.status);
    set("status_changed_at", now());
    set("completed_at", d.kind === "done" ? now() : null);
    set("done_date", doneDateFor(statuses, x.status, todayKey(TIMEZONE), t));
    if (d.clearsDeadline) set("due_date", null);
    log(d.kind === "done" ? "task.completed" : "task.status", { from: t.status, to: x.status, team: t.team });
  } else if (x.do === "priority") {
    if (set("priority", x.priority)) log("task.updated", { changes: { priority: [t.priority, x.priority] } });
  } else if (x.do === "deadline") {
    const due = addDays(todayKey(TIMEZONE), x.days);
    if (set("due_date", due)) log("task.updated", { changes: { due_date: [t.due_date, due] } });
  } else if (x.do === "note") {
    if (set("pending", x.text)) log("task.updated", { changes: { pending: [t.pending, x.text] } });
  } else if (x.do === "tell") {
    const who = x.who === "assignees" ? people : x.who === "creator" ? [t.created_by]
      : x.who === "admins" ? all<{ id: string }>("SELECT id FROM users WHERE is_admin = 1 AND active = 1").map((u) => u.id) : [x.who];
    notify(who, null, { kind: "rule", targetType: "task", targetId: taskId, title: x.text.replaceAll("{task}", t.title) || `“${t.title}” needs a look`, body: `From the rule “${a.name}”` });
  }
}

function overdueFor(rule: Rule): Task[] {
  if (rule.when.on !== "overdue") return [];
  const day = addDays(todayKey(TIMEZONE), -rule.when.days);
  const open = loadStatuses().filter((s) => s.kind === "open").map((s) => s.id);
  return all<Task>(`SELECT * FROM tasks WHERE deleted_at IS NULL AND kind != 'personal' AND due_date IS NOT NULL AND due_date <= ? AND status IN (${open.map(() => "?").join(",")})`, day, ...open)
    .filter((t) => matches(rule, { on: "overdue" }, t));
}

/** Tasks that are already late when a rule is made or switched on are left alone. */
export function skipAlreadyOverdue(id: string, rule: Rule) {
  for (const t of overdueFor(rule)) run("INSERT OR IGNORE INTO automation_runs (automation_id, task_id, key, at) VALUES (?,?,?,?)", id, t.id, t.due_date, now());
}

/** Every minute: overdue rules, once per task and deadline. */
export function runOverdueRules() {
  for (const a of automations()) {
    if (!a.active || a.rule.when.on !== "overdue") continue;
    const actor = get<{ id: string }>("SELECT u.id FROM users u LEFT JOIN automations x ON x.id = ? WHERE u.is_admin = 1 AND u.active = 1 ORDER BY (u.id = x.created_by) DESC LIMIT 1", a.id)?.id;
    if (!actor) return;
    for (const t of overdueFor(a.rule)) {
      if (get("SELECT 1 FROM automation_runs WHERE automation_id = ? AND task_id = ? AND key = ?", a.id, t.id, t.due_date)) continue;
      run("INSERT INTO automation_runs (automation_id, task_id, key, at) VALUES (?,?,?,?)", a.id, t.id, t.due_date, now());
      inGroup(() => apply(a, t.id, actor));
    }
  }
}
