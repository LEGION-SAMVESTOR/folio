import { beforeEach, describe, expect, it } from "vitest";
import { assignKeys } from "@/lib/keytips";
import { all, get, now, run, setSetting, uid } from "@/lib/db";
import { historyOf, inGroup, record, undoGroup } from "@/lib/changes";
import { cleanFormat, DEFAULT_FORMAT, fill } from "@/lib/checkinformat";
import { byPersonCheckin, dailyCheckin, DEFAULT_STATUSES, statusesFor, weeklyCheckin, withNewTeams, type CheckinTask, type ClientLite } from "@/lib/workcfg";
import { allTeams, enabledTeams, loadStatuses, teamCode } from "@/lib/server/workconf";
import { cleanUrl, cleanValue } from "@/lib/taskfields";
import { readInfo } from "@/lib/clientinfo";
import { cleanRule, matches, type Rule } from "@/lib/automation";
import { runOverdueRules, runRules, skipAlreadyOverdue } from "@/lib/server/automations";
import { cleanTasks, taskTitle } from "@/lib/projecttemplates";
import { viewHref } from "@/lib/savedviews";
import { healthIssues, jobStates, problems, reportProblem, runJob, sendHealthAlerts } from "@/lib/health";
import { makeBackup } from "@/lib/backup";
import { addDays, todayKey } from "@/lib/time";

let n = 0;
const mk = (admin = 0) => { const id = uid(); run("INSERT INTO users (id, name, color, is_admin, created_at) VALUES (?,?,?,?,?)", id, `Q${++n}`, "#111111", admin, now()); return { id, name: `Q${n}`, is_admin: admin }; };
let A: any, B: any, client: string, task: string;
const row = () => get<any>("SELECT * FROM tasks WHERE id = ?", task)!;
const people = () => all<{ user_id: string }>("SELECT user_id FROM task_assignees WHERE task_id = ?", task).map((x) => x.user_id).sort();
const rule = (r: Rule, active = 1) => { const id = uid(); run("INSERT INTO automations (id, name, active, rule, created_by, created_at) VALUES (?,?,?,?,?,?)", id, "Rule", active, JSON.stringify(cleanRule(r)), A.id, now()); return id; };

beforeEach(() => {
  run("DELETE FROM automations"); run("DELETE FROM problems"); run("UPDATE users SET is_admin = 0");
  A = mk(1); B = mk(); client = uid(); task = uid();
  run("INSERT INTO clients (id, name, color, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", client, "Cl" + n, "#222222", "active", A.id, now(), now());
  run("INSERT INTO tasks (id, number, client_id, title, status, priority, created_by, created_at, updated_at, team) VALUES (?,?,?,?,?,?,?,?,?,'SD')", task, 5000 + n, client, "Homepage", "in_progress", "medium", A.id, now(), now());
});

describe("check-in format", () => {
  const ZW: ClientLite = { id: "zw", name: "Zing", code: "ZW", kind: "client", sort_order: 1 }, ADD: ClientLite = { id: "add", name: "Additional", code: "ADD", kind: "internal", sort_order: 900 };
  const T = (o: Partial<CheckinTask>): CheckinTask => ({ title: "Banner", client: ZW, status: "in_progress", pending: "", images: null, kind: "task", assignees: ["u1"], done_date: null, start_date: "2026-12-01", ...o });
  const base = { day: "2026-12-10", statuses: DEFAULT_STATUSES, clients: [ZW, ADD], names: new Map([["u1", "Anil"]]) };
  const fmt = (o: any) => cleanFormat({ ...DEFAULT_FORMAT, ...o });

  it("is exactly the old wording until changed", () => {
    const tasks = [T({ pending: "waiting" }), T({ title: "Laptop", client: ADD })];
    expect(dailyCheckin({ ...base, tasks, format: cleanFormat(null) })).toBe(dailyCheckin({ ...base, tasks }));
    expect(weeklyCheckin({ ...base, tasks, format: cleanFormat({}) })).toBe(weeklyCheckin({ ...base, tasks }));
    expect(byPersonCheckin({ ...base, tasks, format: cleanFormat("junk") })).toBe(byPersonCheckin({ ...base, tasks }));
  });
  it("uses the new wording and grouping", () => {
    const daily = { ...DEFAULT_FORMAT.daily, title: "Update {date}", line: "{task} ({people}): {update}", groupBy: "person" };
    expect(dailyCheckin({ ...base, tasks: [T({})], format: fmt({ daily, say: { in_progress: "working on it" } }) })).toBe("Update 10/12/2026\n\nAnil\n• Banner (Anil): working on it");
    const st = dailyCheckin({ ...base, tasks: [T({}), T({ title: "Laptop", client: ADD })], format: fmt({ daily: { ...daily, groupBy: "status" } }) });
    expect(st.split("\n")[2]).toBe("In Progress");
  });
  it("renames the heading for other work, and can drop the title", () => {
    const out = dailyCheckin({ ...base, tasks: [T({ title: "Laptop", client: ADD })], format: fmt({ daily: { ...DEFAULT_FORMAT.daily, title: "", extra: "Office" } }) });
    expect(out).toContain("Office\n• Laptop");
    expect(out.startsWith("\n")).toBe(false);
  });
  it("falls back when a line would leave the task out", () => expect(cleanFormat({ daily: { line: "hello" } }).daily.line).toBe(DEFAULT_FORMAT.daily.line));
  it("leaves out double-bracket parts that are empty, and doesn't read brackets in task names", () => {
    expect(fill("{task}[[ - {note}]][[ [{done}]]]", { task: "A", note: "", done: "" })).toBe("A");
    expect(fill("{task}[[ - {note}]][[ [{done}]]]", { task: "A", note: "n", done: "1/1" })).toBe("A - n [1/1]");
    expect(fill("{task}", { task: "[[x]] {note}", note: "no" })).toBe("[[x]] {note}");
  });
});

describe("teams", () => {
  it("starts with SD, CRO and GD, and follows the saved list", () => {
    expect(allTeams().map((t) => t.id)).toEqual(["SD", "CRO", "GD"]);
    setSetting("teams", JSON.stringify([{ id: "SD", code: "DEV", name: "Developers" }, { id: "MKT", code: "MKT", name: "Marketing" }]));
    setSetting("teams_enabled", JSON.stringify(["MKT", "GONE"]));
    expect(teamCode("SD")).toBe("DEV");
    expect(enabledTeams()).toEqual(["MKT"]);
    expect(statusesFor(loadStatuses(), "MKT").length).toBeGreaterThan(3);
    run("DELETE FROM settings WHERE key IN ('teams','teams_enabled')");
  });
  it("gives a removed or unknown team the general statuses", () => {
    expect(statusesFor(DEFAULT_STATUSES, "NOPE").map((s) => s.id)).toEqual(statusesFor(DEFAULT_STATUSES, null).map((s) => s.id));
    expect(withNewTeams(DEFAULT_STATUSES, [{ id: "SD", code: "SD", name: "" }])).toBe(DEFAULT_STATUSES);
  });
});

describe("task fields and client info", () => {
  it("only accepts real web addresses", () => {
    expect(cleanUrl("razzaiworld.com/a")).toBe("https://razzaiworld.com/a");
    expect(cleanUrl("localhost:3000")).toBe("https://localhost:3000/");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "two words", "", "file:///c:/x"]) expect(cleanUrl(bad)).toBeNull();
  });
  it("checks values against the kind of field", () => {
    const f = (type: any, options: string[] = []) => ({ name: "F", type, options });
    expect(cleanValue(f("number"), "1,200.5")).toBe("1200.5");
    expect(() => cleanValue(f("number"), "abc")).toThrow(/number/);
    expect(() => cleanValue(f("select", ["A"]), "B")).toThrow(/choices/);
    expect(cleanValue(f("checkbox"), "1")).toBe("1");
    expect(cleanValue(f("text"), "   ")).toBeNull();
  });
  it("can be undone and shows in the task's history", () => {
    const f = uid();
    run("INSERT INTO task_fields (id, name, type, created_at) VALUES (?,?,?,?)", f, "Store link", "url", now());
    const g = inGroup(() => { run("INSERT INTO task_values VALUES (?,?,?)", task, f, "https://a.com/"); record(A.id, "task", task, `field:${f}`, null, "https://a.com/"); return get<any>("SELECT group_id FROM changes ORDER BY id DESC LIMIT 1")!.group_id; });
    expect(historyOf("task", task, A)[0]).toMatchObject({ label: "Store link", from: "Empty", to: "https://a.com/" });
    undoGroup(g, A);
    expect(get("SELECT 1 FROM task_values WHERE task_id = ?", task)).toBeUndefined();
  });
  it("cleans client info", () => {
    const i = readInfo(JSON.stringify({ links: [{ label: "Store", url: "x.com" }, { label: "Bad", url: "javascript:alert(1)" }], people: [{}, { name: "Raj" }], themes: "no", notes: ["abc", "abc", "../x"] }));
    expect(i).toEqual({ links: [{ label: "Store", url: "https://x.com/" }], people: [{ name: "Raj", role: "", contact: "" }], themes: [], notes: ["abc"] });
    expect(readInfo("not json").links).toEqual([]);
  });
});

describe("automations", () => {
  it("adds a person when a task reaches a status, once", () => {
    const id = rule({ when: { on: "status", status: "checking" }, only: {}, then: [{ do: "assign", user: B.id }] });
    runRules([{ on: "status", status: "done" }], task, A.id);
    expect(people()).toEqual([]);
    runRules([{ on: "status", status: "checking" }], task, A.id);
    runRules([{ on: "status", status: "checking" }], task, A.id);
    expect(people()).toEqual([B.id]);
    expect(get<any>("SELECT count(*) AS n FROM notifications WHERE user_id = ?", B.id).n).toBe(1);
    expect(get<any>("SELECT runs FROM automations WHERE id = ?", id).runs).toBe(2);
  });
  it("respects only-if, switched-off rules and personal to-dos", () => {
    const r: Rule = { when: { on: "created" }, only: { client: "other" }, then: [{ do: "priority", priority: "urgent" }] };
    rule(r); rule({ ...r, only: {} }, 0);
    runRules([{ on: "created" }], task, A.id);
    expect(row().priority).toBe("medium");
    rule({ ...r, only: { client, team: "SD" } });
    run("UPDATE tasks SET kind = 'personal' WHERE id = ?", task);
    runRules([{ on: "created" }], task, A.id);
    expect(row().priority).toBe("medium");
    run("UPDATE tasks SET kind = 'task' WHERE id = ?", task);
    runRules([{ on: "created" }], task, A.id);
    expect(row().priority).toBe("urgent");
  });
  it("sets the done date like a person would, and undoes with the change that started it", () => {
    rule({ when: { on: "status", status: "checking" }, only: {}, then: [{ do: "status", status: "done" }, { do: "note", text: "ok" }] });
    const g = inGroup(() => {
      run("UPDATE tasks SET status = 'checking' WHERE id = ?", task); record(A.id, "task", task, "status", "in_progress", "checking");
      runRules([{ on: "status", status: "checking" }], task, A.id);
      return get<any>("SELECT group_id FROM changes ORDER BY id DESC LIMIT 1")!.group_id;
    });
    expect([row().status, row().done_date, row().pending]).toEqual(["done", todayKey("Asia/Kolkata"), "ok"]);
    expect(undoGroup(g, A).ok).toBe(true);
    expect([row().status, row().done_date, row().pending]).toEqual(["in_progress", null, ""]);
  });
  it("a rule that can't finish is written down, not thrown", () => {
    rule({ when: { on: "created" }, only: {}, then: [{ do: "assign", user: "nobody" }] });
    expect(() => runRules([{ on: "created" }], task, A.id)).not.toThrow();
    expect(problems()[0].source).toBe("automation");
  });
  it("overdue: leaves tasks that were already late, then runs once per deadline", () => {
    const day = todayKey("Asia/Kolkata");
    run("UPDATE tasks SET due_date = ? WHERE id = ?", addDays(day, -5), task);
    const r: Rule = { when: { on: "overdue", days: 2 }, only: {}, then: [{ do: "priority", priority: "urgent" }] };
    const id = rule(r);
    skipAlreadyOverdue(id, r);
    runOverdueRules();
    expect(row().priority).toBe("medium");
    run("UPDATE tasks SET due_date = ? WHERE id = ?", addDays(day, -1), task);
    runOverdueRules();
    expect(row().priority).toBe("medium");
    run("UPDATE tasks SET due_date = ? WHERE id = ?", addDays(day, -2), task);
    runOverdueRules();
    expect(row().priority).toBe("urgent");
    run("UPDATE tasks SET priority = 'low' WHERE id = ?", task);
    runOverdueRules();
    expect(row().priority).toBe("low");
  });
  it("refuses rules that make no sense", () => {
    expect(() => cleanRule({ when: { on: "created" }, then: [] })).toThrow(/at least one/);
    expect(() => cleanRule({ when: { on: "status", status: "done" }, then: [{ do: "status", status: "done" }] })).toThrow(/already/);
    expect(matches({ when: { on: "created" }, only: { priority: "high" }, then: [] }, { on: "created" }, { client_id: "c", team: null, priority: "low" })).toBe(false);
  });
});

describe("templates and saved views", () => {
  it("names the tasks", () => {
    expect(taskTitle("Design", "Blue kurta")).toBe("Blue kurta: Design");
    expect(taskTitle("Design {name} banner", "Diwali")).toBe("Design Diwali banner");
    expect(taskTitle("{name}: Design", "")).toBe("Design");
  });
  it("cleans tasks", () => expect(cleanTasks([{ title: " A ", start: -3, due: "" }, { title: "" }, { title: "B", due: 999 }])).toMatchObject([{ title: "A", start: 0, due: null }, { title: "B", due: 365 }]));
  it("only leads to Folio's own lists", () => {
    for (const ok of ["/tasks", "/tasks/all?client=a&status=checking", "/clients/ab_1?view=board"]) expect(viewHref(ok)).toBe(ok);
    for (const bad of ["//evil.com", "/admin", "https://x.com", "/tasks#x", "/tasks?a=b c", "javascript:1", "/tasks/../admin"]) expect(viewHref(bad)).toBeNull();
  });
});

describe("health", () => {
  it("counts a repeated problem once, and starts again after it is cleared", () => {
    reportProblem("page", new Error("Boom")); reportProblem("page", new Error("Boom"));
    expect(problems()).toHaveLength(1);
    expect(problems()[0].count).toBe(2);
    run("UPDATE problems SET cleared_at = 1");
    reportProblem("page", "Boom");
    expect(problems()[0].count).toBe(1);
  });
  it("a failing job doesn't stop, and tells the admin once, and again when it's sorted", () => {
    run("DELETE FROM notifications"); run("DELETE FROM settings WHERE key = 'health_alerts'");
    makeBackup("manual");
    expect(() => runJob("Backups", () => { throw new Error("disk full"); })).not.toThrow();
    expect(jobStates().find((j) => j.name === "Backups")).toMatchObject({ fails: 1, error: "disk full" });
    sendHealthAlerts(); sendHealthAlerts();
    const mine = () => all<{ title: string }>("SELECT title FROM notifications WHERE user_id = ? AND title LIKE '%backup%' ORDER BY rowid", A.id).map((x) => x.title);
    expect(mine()).toEqual(["The last backup failed"]);
    expect(all("SELECT 1 FROM notifications WHERE user_id = ?", B.id)).toHaveLength(0);
    (globalThis as any).__folioJobState.get("Backups").failedAt = 0;
    runJob("Backups", () => {});
    sendHealthAlerts();
    expect(mine()).toEqual(["The last backup failed", "Sorted: The last backup failed"]);
    expect(healthIssues().some((i) => i.key === "backup")).toBe(false);
  });
  it("checks each daily backup opens", () => {
    makeBackup("daily");
    expect(get<any>("SELECT value FROM settings WHERE key = 'backup_check_error'")!.value).toBe("");
  });
});

describe("sidebar keys", () => {
  it("keeps Folio's own letters and numbers the rest", () => {
    const ids = ["search", "/", "section:Work", "/tasks", ...Array.from({ length: 10 }, (_, i) => `/p/${i}`)];
    const k = assignKeys(ids);
    expect(k.slice(0, 5)).toEqual(["S", "H", "1", "T", "2"]);
    expect(k.at(-1)).toBe("002");
    expect(new Set(k).size).toBe(k.length);
  });
});
