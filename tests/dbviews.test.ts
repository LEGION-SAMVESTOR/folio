import { describe, expect, it } from "vitest";
import { applyView, defaultsForNewRow, groupRows, type DbRow, type Property } from "@/lib/dbtypes";

const status: Property = { id: "st", name: "Status", type: "status", position: 1, config: { options: [
  { id: "o1", name: "Not started", color: "gray", group: "todo" }, { id: "o2", name: "Doing", color: "blue", group: "in_progress" }, { id: "o3", name: "Done", color: "green", group: "complete" },
] } };
const amount: Property = { id: "amt", name: "Amount", type: "number", position: 2, config: {} };
const owner: Property = { id: "own", name: "Owner", type: "person", position: 3, config: {} };
const due: Property = { id: "due", name: "Due", type: "date", position: 4, config: {} };
const total: Property = { id: "tot", name: "Total", type: "formula", position: 5, config: { expression: 'prop("Amount") * 2' } };
const props = [status, amount, owner, due, total];
const row = (id: string, title: string, cells: Record<string, unknown>): DbRow => ({ id, title, icon: null, number: 1, created_at: 0, created_by: "me", updated_at: 0, updated_by: "me", cells });
const rows = [
  row("a", "Alpha", { st: "o1", amt: 100, own: ["me"], due: { start: "2026-12-05" } }),
  row("b", "Beta", { st: "o2", amt: 300, own: ["you"], due: { start: "2026-12-15" } }),
  row("c", "Gamma", { st: "o3", amt: 50 }),
];
const ctx = { me: "me", today: "2026-12-10", users: new Map([["me", { name: "Me" }], ["you", { name: "You" }]]) };

describe("database views", () => {
  it("filters with AND / OR", () => {
    const f = [{ id: "1", prop: "amt", op: "gt", value: 75 }, { id: "2", prop: "own", op: "me" }];
    expect(applyView(rows, props, { filters: f }, ctx).map((r) => r.id)).toEqual(["a"]);
    expect(applyView(rows, props, { filters: f, filterMode: "or" }, ctx).map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("date filters and empties", () => {
    expect(applyView(rows, props, { filters: [{ id: "1", prop: "due", op: "past" }] }, ctx).map((r) => r.id)).toEqual(["a"]);
    expect(applyView(rows, props, { filters: [{ id: "1", prop: "due", op: "empty" }] }, ctx).map((r) => r.id)).toEqual(["c"]);
  });
  it("filters and sorts on formula results", () => {
    expect(applyView(rows, props, { filters: [{ id: "1", prop: "tot", op: "gte", value: 200 }] }, ctx).map((r) => r.id)).toEqual(["a", "b"]);
    expect(applyView(rows, props, { sorts: [{ prop: "tot", dir: "desc" }] }, ctx).map((r) => r.id)).toEqual(["b", "a", "c"]);
  });
  it("sorts status by option order, empty values last", () => {
    expect(applyView(rows, props, { sorts: [{ prop: "st", dir: "desc" }] }, ctx).map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(applyView(rows, props, { sorts: [{ prop: "due", dir: "asc" }] }, ctx).map((r) => r.id)).toEqual(["a", "b", "c"]);
  });
  it("search matches title and cell text", () => {
    expect(applyView(rows, props, {}, { ...ctx, search: "doing" }).map((r) => r.id)).toEqual(["b"]);
  });
  it("groups by status and gives new rows the right defaults", () => {
    const g = groupRows(rows, status, []);
    expect(g.map((x) => [x.label, x.rows.length])).toEqual([["No Status", 0], ["Not started", 1], ["Doing", 1], ["Done", 1]]);
    expect(defaultsForNewRow({ filters: [{ id: "1", prop: "own", op: "me" }] }, props, { prop: "st", key: "o2" }, "me")).toEqual({ own: ["me"], st: "o2" });
  });
});
