import { beforeEach, describe, expect, it } from "vitest";
import { all, get, now, run, uid } from "@/lib/db";
import { historyOf, inGroup, lastUndoable, latestChange, record, recordRemoved, removedRecords, restoreChange, undoGroup } from "@/lib/changes";

let n = 0;
let A: any, B: any, C: any;
const mk = (admin = 0) => { const id = uid(); run("INSERT INTO users (id, name, color, is_admin, created_at) VALUES (?,?,?,?,?)", id, `P${++n}`, "#111111", admin, now()); return { id, name: `P${n}`, is_admin: admin }; };
let client: string, task: string;
const t = (f: string) => (get<any>("SELECT * FROM tasks WHERE id = ?", task) as any)[f];
/** what updateTask does: change the columns and write down old and new */
const set = (me: any, patch: Record<string, unknown>) => inGroup(() => {
  for (const [k, v] of Object.entries(patch)) { const old = t(k); run(`UPDATE tasks SET ${k} = ? WHERE id = ?`, v as any, task); record(me.id, "task", task, k, old, v); }
  return get<any>("SELECT max(id) AS id, group_id FROM changes")!.group_id as string;
});
const assign = (...us: any[]) => { run("DELETE FROM task_assignees WHERE task_id = ?", task); for (const u of us) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", task, u.id); };

beforeEach(() => {
  A = mk(); B = mk(); C = mk();
  client = uid(); task = uid();
  run("INSERT INTO clients (id, name, color, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", client, "Co" + n, "#222222", "active", A.id, now(), now());
  run("INSERT INTO tasks (id, number, client_id, title, status, priority, created_by, created_at, updated_at, team) VALUES (?,?,?,?,?,?,?,?,?,'SD')", task, 1000 + n, client, "Homepage", "to_be_started", "medium", A.id, now(), now());
  assign(B);
});

describe("quick undo", () => {
  it("puts status, deadline and the done date back together", () => {
    run("UPDATE tasks SET status = 'done', done_date = '2026-12-01', completed_at = 5, due_date = '2026-12-20' WHERE id = ?", task);
    const g1 = set(A, { status: "in_progress", done_date: null, completed_at: null, due_date: null });
    const r = undoGroup(g1, A);
    expect(r.ok).toBe(true);
    expect([t("status"), t("done_date"), t("completed_at"), t("due_date")]).toEqual(["done", "2026-12-01", 5, "2026-12-20"]);
  });
  it("undoing Done clears the done date it set", () => {
    const g1 = set(A, { status: "done", done_date: "2026-12-11", completed_at: 9 });
    undoGroup(g1, A);
    expect([t("status"), t("done_date"), t("completed_at")]).toEqual(["to_be_started", null, null]);
  });
  it("only reverses your own changes", () => {
    const g1 = set(A, { status: "done" });
    expect(() => undoGroup(g1, B)).toThrow(/your own/);
    expect(t("status")).toBe("done");
  });
  it("asks before overwriting a newer change, and asks again if it moves once more", () => {
    const g1 = set(A, { status: "done" });
    set(B, { status: "in_progress" });
    const r = undoGroup(g1, A);
    if (r.ok) throw new Error("should have asked");
    expect(r.conflicts[0]).toMatchObject({ by: B.name, field: "Status" });
    expect(t("status")).toBe("in_progress");
    set(B, { status: "done" });
    set(B, { status: "in_progress" });
    expect(undoGroup(g1, A, { [r.conflicts[0].changeId]: '"stuck"' }).ok).toBe(false);
    expect(undoGroup(g1, A, { [r.conflicts[0].changeId]: r.conflicts[0].seen }).ok).toBe(true);
    expect(t("status")).toBe("to_be_started");
  });
  it("redo: undoing the undo", () => {
    const g1 = set(A, { priority: "high" });
    inGroup(() => undoGroup(g1, A));
    expect(t("priority")).toBe("medium");
    const last = latestChange(A.id)!;
    expect(last.undo).toBe(true);
    inGroup(() => undoGroup(last.group, A));
    expect(t("priority")).toBe("high");
    expect(latestChange(A.id)!.undo).toBe(false);
  });
  it("Ctrl+Z walks back one step at a time, never a step already undone", () => {
    const g1 = set(A, { priority: "high" }), g2 = set(A, { title: "Home page" });
    expect(lastUndoable(A)).toBe(g2);
    inGroup(() => undoGroup(g2, A));
    expect(lastUndoable(A)).toBe(g1);
    inGroup(() => undoGroup(g1, A));
    expect(lastUndoable(A)).toBe(null);
    expect([t("title"), t("priority")]).toEqual(["Homepage", "medium"]);
  });
  it("a bulk edit is one undo", () => {
    const first = task, second = uid();
    run("INSERT INTO tasks (id, number, client_id, title, status, priority, created_by, created_at, updated_at, team) SELECT ?, number + 5000, client_id, 'Second', status, priority, created_by, created_at, updated_at, team FROM tasks WHERE id = ?", second, first);
    const g1 = inGroup(() => { set(A, { priority: "high" }); task = second; return set(A, { priority: "high" }); });
    expect(latestChange(A.id)!.label).toBe("2 tasks: priority changed to High");
    undoGroup(g1, A);
    expect(all<any>("SELECT priority FROM tasks WHERE id IN (?, ?)", first, second).map((x) => x.priority)).toEqual(["medium", "medium"]);
  });
  it("history is only ever added to", () => {
    const g1 = set(A, { priority: "high" });
    const before = all("SELECT * FROM changes WHERE entity_id = ?", task);
    undoGroup(g1, A);
    const after = all("SELECT * FROM changes WHERE entity_id = ?", task);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.length).toBe(before.length + 1);
    expect(get("SELECT 1 FROM activity_log WHERE task_id = ?", task)).toBeTruthy();
  });
});

describe("who may restore", () => {
  it("an assignee may put a status back but not the client or a deletion", () => {
    set(A, { status: "done" });
    const st = get<any>("SELECT max(id) AS id FROM changes")!.id;
    const other = uid();
    run("INSERT INTO clients (id, name, color, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", other, "X", "#222222", "active", A.id, now(), now());
    set(A, { client_id: other });
    const cl = get<any>("SELECT max(id) AS id FROM changes")!.id;
    expect(restoreChange(st, B).ok).toBe(true);
    expect(() => restoreChange(cl, B)).toThrow(/permission/);
    expect(t("client_id")).toBe(other);
  });
  it("someone with no edit rights can look but not restore", () => {
    set(A, { status: "done" });
    const id = get<any>("SELECT max(id) AS id FROM changes")!.id;
    expect(historyOf("task", task, C)).toHaveLength(1);
    expect(historyOf("task", task, C)[0].canRestore).toBe(false);
    expect(() => restoreChange(id, C)).toThrow(/permission/);
  });
  it("an undo fails once the person has lost access", () => {
    const g1 = set(B, { status: "done" });
    assign(C);
    expect(() => undoGroup(g1, B)).toThrow(/permission/);
    expect(t("status")).toBe("done");
  });
  it("a personal to-do's history is private", () => {
    run("UPDATE tasks SET kind = 'personal' WHERE id = ?", task);
    set(A, { status: "done" });
    expect(historyOf("task", task, mk(1))).toEqual([]);
  });
  it("won't give two clients the same code", () => {
    const other = uid();
    run("UPDATE clients SET code = 'ZZ1' WHERE id = ?", client);
    record(A.id, "client", client, "code", "ZZ1", "ZZ2");
    run("UPDATE clients SET code = 'ZZ2' WHERE id = ?", client);
    run("INSERT INTO clients (id, name, color, status, code, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)", other, "Y", "#222222", "active", "ZZ1", A.id, now(), now());
    expect(() => restoreChange(get<any>("SELECT max(id) AS id FROM changes")!.id, A)).toThrow(/another client/);
  });
});

describe("removed columns", () => {
  it("come back with their values", () => {
    const db = uid(), row = uid(), prop = uid();
    for (const [id, kind, parent] of [[db, "database", null], [row, "row", db]] as const) run("INSERT INTO pages (id, parent_id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,'workspace',?,1,?,?,?,?)", id, parent, kind, "T", A.id, A.id, now(), A.id, now());
    run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", prop, db, "Budget", "number", "{}", 1);
    run("INSERT INTO db_cells (row_id, property_id, value) VALUES (?,?,?)", row, prop, "42");
    recordRemoved(A.id, `db_properties:${prop}`, "“Budget” column", [{ table: "db_properties", row: get<any>("SELECT * FROM db_properties WHERE id = ?", prop)! }, ...all<any>("SELECT * FROM db_cells WHERE property_id = ?", prop).map((r) => ({ table: "db_cells", row: r }))]);
    run("DELETE FROM db_cells WHERE property_id = ?", prop); run("DELETE FROM db_properties WHERE id = ?", prop);
    const mine = removedRecords(A).filter((r) => r.name.includes("Budget"));
    expect(mine).toHaveLength(1);
    expect(restoreChange(mine[0].changeId, A).ok).toBe(true);
    expect(get<any>("SELECT value FROM db_cells WHERE property_id = ?", prop)!.value).toBe("42");
    expect(removedRecords(A).filter((r) => r.changeId === mine[0].changeId)).toHaveLength(0);
  });
});
