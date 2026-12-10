import { describe, expect, it } from "vitest";
import {
  DEFAULT_STATUSES, byPersonCheckin, compareClients, dailyCheckin, doneDateFor, gdCheckin, mergeStatuses, statusesFor, weeklyCheckin,
  type CheckinTask, type ClientLite,
} from "../src/lib/workcfg";
import { buildClientSummaries, summaryMessage, type SumEntry } from "../src/lib/summary";
import { parseDay, parsePeople, parseStatus, planImport } from "../src/lib/sheetimport";

const C = (id: string, code: string | null, kind = "client", sort = 100): ClientLite => ({ id, name: code ? `${code} Co` : id, code, kind, sort_order: sort });
const ZW = C("zw", "ZW"), KN = C("kn", "KN"), AUJ = C("auj", "AUJ"), SV = C("sv", "SV"), ADD = { ...C("internal-add", "ADD", "internal", 900), name: "Additional" };
const T = (o: Partial<CheckinTask> & { title: string; client: ClientLite }): CheckinTask =>
  ({ status: "in_progress", pending: "", images: null, kind: "task", assignees: [], done_date: null, start_date: "2026-12-01", ...o });
const S = DEFAULT_STATUSES;

describe("client order", () => {
  it("puts ZW, KN, RW, AUJ, BM first, then other clients, then internal", () => {
    const list = [ADD, SV, AUJ, KN, ZW].sort((a, b) => compareClients(a, b));
    expect(list.map((c) => c.code)).toEqual(["ZW", "KN", "AUJ", "SV", "ADD"]);
  });
  it("follows a custom order", () => {
    expect([ZW, KN, SV].sort((a, b) => compareClients(a, b, ["SV", "KN"])).map((c) => c.code)).toEqual(["SV", "KN", "ZW"]);
  });
});

describe("statuses", () => {
  it("filters by team", () => {
    expect(statusesFor(S, "SD").map((s) => s.id)).toContain("preview_sent");
    expect(statusesFor(S, "GD").map((s) => s.id)).not.toContain("cancelled");
    expect(statusesFor(S, "CRO").map((s) => s.id)).toContain("under_updation");
  });
  it("applies admin overrides and allows extra statuses", () => {
    const m = mergeStatuses([{ id: "done", label: "Finished" }, { id: "bogus", label: "x" }]);
    expect(m.find((s) => s.id === "done")?.label).toBe("Finished");
    expect(m.find((s) => s.id === "bogus")?.kind).toBe("open");
  });
  it("stamps, keeps and clears the done date", () => {
    expect(doneDateFor(S, "done", "2026-12-10", { status: "in_progress", done_date: null })).toBe("2026-12-10");
    expect(doneDateFor(S, "preview_sent", "2026-12-10", { status: "in_progress", done_date: null })).toBe("2026-12-10");
    expect(doneDateFor(S, "done", "2026-12-10", { status: "done", done_date: "2026-12-02" })).toBe("2026-12-02");
    expect(doneDateFor(S, "in_progress", "2026-12-10", { status: "done", done_date: "2026-12-02" })).toBeNull();
  });
});

describe("check-in text", () => {
  const day = "2026-12-10";
  const tasks = [
    T({ title: "Homepage banner", client: KN, pending: "Waiting for copy" }),
    T({ title: "PDP revamp", client: ZW }),
    T({ title: "Old launch", client: ZW, status: "done", done_date: "2026-12-09" }),
    T({ title: "Launch email", client: ZW, status: "done", done_date: day }),
    T({ title: "Team training", client: ADD }),
    T({ title: "Not started yet", client: AUJ, start_date: "2026-12-12" }),
  ];
  const text = dailyCheckin({ day, tasks, statuses: S, clients: [ZW, KN, AUJ, SV, ADD] });
  it("matches the sheet format", () => {
    expect(text).toBe([
      "Checkins [10/12/2026]",
      "", "ZW", "• Launch email - Done", "• PDP revamp - In Progress",
      "", "KN", "• Homepage banner - Waiting for copy",
      "", "AUJ",
      "", "Additional tasks", "• Team training - In Progress",
    ].join("\n"));
  });
  it("follows the sheet formula: only In Progress, plus Done / Preview Sent / Message Sent on their day", () => {
    const t = dailyCheckin({ day, statuses: S, clients: [ZW], tasks: [
      T({ title: "On hold", client: ZW, status: "hold", pending: "Client Confirmation Pending" }),
      T({ title: "Being checked", client: ZW, status: "checking" }),
      T({ title: "Not yet", client: ZW, status: "to_be_started" }),
      T({ title: "Waiting", client: ZW, status: "confirmation" }),
      T({ title: "Preview", client: ZW, status: "preview_sent", pending: "To Akash Sir", done_date: day, seq: 1 }),
      T({ title: "Msg A", client: ZW, status: "message_sent", pending: "Raktinder Sir", done_date: day, seq: 2 }),
      T({ title: "Msg B", client: ZW, status: "message_sent", pending: "to Akash sir", done_date: day, seq: 3 }),
      T({ title: "Msg C", client: ZW, status: "message_sent", done_date: day, seq: 4 }),
      T({ title: "Finished", client: ZW, status: "done", pending: "Tested and set live", done_date: day, seq: 5 }),
    ] });
    expect(t).toBe([
      "Checkins [10/12/2026]", "",
      "ZW", "• Preview - Preview Sent", "• Msg A - Message Sent to Raktinder Sir", "• Msg B - Message Sent to Akash sir", "• Msg C - Message Sent", "• Finished - Done",
    ].join("\n"));
  });
  it("gives a heading to every client that has tasks, like the sheet", () => {
    const t = dailyCheckin({ day, statuses: S, clients: [ZW, KN, SV, ADD], present: new Set(["zw", "sv", "internal-add"]), tasks: [] });
    expect(t).toBe("Checkins [10/12/2026]\n\nZW\n\nSV\n\nAdditional tasks");
  });
  it("adds the conversion block", () => {
    const t = dailyCheckin({ day, tasks: [], statuses: S, clients: [AUJ], conversions: [
      { client: AUJ, product: "Mustard Kaftan", platform: "Shopify", new_pct: 2.5, old_pct: 1.8 },
      { client: AUJ, product: "Mustard Kaftan", platform: "Eraya", new_pct: 3, old_pct: null },
    ] });
    expect(t).toContain("Conversion\nAUJ - Mustard Kaftan - Shopify -- 2.5% || 1.8%\nEraya -- 3% || –");
  });
  it("weekly: tasks started in the last 7 days, completed vs pending, by client", () => {
    const w = weeklyCheckin({ day, statuses: S, clients: [ZW, KN, ADD], present: new Set(["zw", "kn", "internal-add"]), tasks: [
      T({ title: "Badge update", client: ZW, status: "done", done_date: "2026-12-05", start_date: "2026-12-04", seq: 1 }),
      T({ title: "Audit", client: ZW, status: "message_sent", pending: "Raktinder Sir", done_date: "2026-12-09", start_date: "2026-12-05", seq: 2 }),
      T({ title: "Duvet cover", client: ZW, status: "paused", pending: "Paused due to script", start_date: "2026-12-06", seq: 3 }),
      T({ title: "Started long ago", client: KN, start_date: "2026-11-20" }),
      T({ title: "Dropped", client: KN, status: "cancelled", start_date: "2026-12-08" }),
      T({ title: "Account creation", client: ADD, status: "done", done_date: "2026-12-03", start_date: "2026-12-03" }),
    ] });
    expect(w).toBe([
      "Weekly Checkins [03/12/2026 - 10/12/2026]", "",
      "Task Completed/Done", "",
      "ZW", "Badge update - Done", "",
      "KN", "",
      "Additional tasks", "Account creation - Done", "",
      "=".repeat(88), "",
      "Task Pending/Paused", "",
      "ZW", "Audit - Raktinder Sir [09/12/2026]", "Duvet cover - Paused due to script", "",
      "KN", "",
      "Additional tasks",
    ].join("\n"));
  });
  it("by person and GD formats", () => {
    const p = byPersonCheckin({ day, statuses: S, names: new Map([["u1", "Anil"]]), tasks: [T({ title: "Banner", client: KN, assignees: ["u1"] })] });
    expect(p).toBe("Anil:\n>Banner - KN");
    const g = gdCheckin({ day, statuses: S, tasks: [T({ title: "Lookbook", client: KN, images: 32 })] });
    expect(g).toContain("♦ KN Co : 32 images (Lookbook) — In Progress");
  });
});

describe("daily client summary", () => {
  const e = (o: Partial<SumEntry>): SumEntry => ({
    id: "e", task_id: "t1", task_title: "PDP", task_number: 1, task_team: "SD", task_status: "in_progress", task_pending: "",
    client_id: "zw", client_name: "Zing", client_code: "ZW", client_kind: "client", client_color: "#f00",
    author_id: "u1", type: "update", text: "did a thing", images: "[]", created_at: 1000, minutes: null, ...o,
  });
  const cards = buildClientSummaries(
    [e({}), e({ id: "e2", type: "blocker", text: "waiting on assets", created_at: 2000 }), e({ id: "e3", task_id: "t2", task_title: "Banner", images: '["a","b"]', text: "" })],
    [{ action: "task.status", user_id: "u2", client_id: "zw", task_id: "t1", task_title: "PDP", meta: '{"from":"to_be_started","to":"in_progress"}', at: 1500 }],
    new Map([["zw", { name: "Zing", code: "ZW", kind: "client", color: "#f00" }]]),
  );
  it("groups per client and task, flags blockers first", () => {
    expect(cards).toHaveLength(1);
    expect(cards[0].blockers).toBe(1);
    expect(cards[0].people.sort()).toEqual(["u1", "u2"]);
    expect(cards[0].tasks[0].title).toBe("PDP");
    expect(cards[0].tasks[0].changes).toEqual([{ user_id: "u2", at: 1500, from: "to_be_started", to: "in_progress" }]);
  });
  it("formats a WhatsApp message", () => {
    const msg = summaryMessage(cards, { dayLabel: "Today", statusLabel: (s) => s, name: (u) => (u === "u1" ? "Anil" : "Rahul"), time: () => "10:00" });
    expect(msg).toContain("*ZW · Zing* — Today");
    expect(msg).toContain("⚠ Blocker: waiting on assets (Anil, 10:00)");
    expect(msg).toContain("↳ to_be_started → in_progress");
    expect(msg).toContain("Images added [2 images]");
  });
});

describe("sheet import parsing", () => {
  it("reads sheet dates and names", () => {
    expect(parseDay("05/12/2026")).toBe("2026-12-05");
    expect(parseDay("5/1/26")).toBe("2026-01-05");
    expect(parseDay(new Date(Date.UTC(2026, 5, 3)))).toBe("2026-06-03");
    expect(parseDay("31/13/2026")).toBeNull();
    expect(parsePeople("Anil Sir, Simar Ma'am")).toEqual(["Anil", "Simar"]);
    expect(parseStatus("Preview Sent")).toBe("preview_sent");
    expect(parseStatus("Under Updation")).toBe("under_updation");
    expect(parseStatus("")).toBe("to_be_started");
  });
  it("plans a workbook", () => {
    const plan = planImport({
      "SD Checkins": [
        ["Client Name", "Task", "Status", "Pending", "Done Date", "Assigned to", "Start Date"],
        ["ZW", "PDP revamp", "In Progress", "", "", "Anil Sir", "01/12/2026"],
        ["", "Footer fix", "Done", "", "09/12/2026", "Anil Sir, Rahul Sir", "02/12/2026"],
        ["CON", "AUJ - Mustard Floral Kaftan daily conversion", "In Progress", "", "", "", ""],
      ],
      "GD Checkins": [["Client Name", "Task", "Status", "Pending", "Assigned to"], ["KN", "Lookbook", "Under Updation", "12 Updation", "Simar Ma'am"]],
      "Master Sheet": [["Date", "SD Checkins", "SD Remarks", "CRO Checkins", "CRO Remarks", "GD Checkins"], ["09/12/2026", "Checkins [09/12/2026]", "ok", "", "", "GD text"]],
      "Daily Tasks": [["Client", "Task", "Assigned To"], ["CON", "AUJ - Mustard Floral Kaftan daily conversion", "Rahul Sir"]],
    });
    expect(plan.tasks).toHaveLength(4);
    expect(plan.tasks[1]).toMatchObject({ code: "ZW", status: "done", doneDate: "2026-12-09", assignees: ["Anil", "Rahul"] });
    expect(plan.tasks[2].kind).toBe("conversion");
    expect(plan.tasks[3]).toMatchObject({ team: "GD", images: 12, pending: "Updation", status: "under_updation" });
    expect(plan.archives).toEqual([
      { day: "2026-12-09", team: "SD", text: "Checkins [09/12/2026]", remarks: "ok" },
      { day: "2026-12-09", team: "GD", text: "GD text", remarks: "" },
    ]);
    expect(plan.daily[0].kind).toBe("conversion");
    expect(plan.people).toEqual(["Anil", "Rahul", "Simar"]);
    expect(plan.warnings).toEqual(["No “CRO Checkins” tab found"]);
  });
});

describe("check-in exclusions", () => {
  const day = "2026-12-10";
  it("never shows paused or cancelled tasks, even if the admin flags them for the daily list", () => {
    const st = mergeStatuses([{ id: "paused", inDaily: true }, { id: "cancelled", inDaily: true }]);
    const out = dailyCheckin({ day, statuses: st, clients: [ZW], tasks: [
      T({ title: "Paused one", client: ZW, status: "paused" }),
      T({ title: "Cancelled one", client: ZW, status: "cancelled", done_date: day }),
      T({ title: "Running one", client: ZW }),
    ] });
    expect(out).toContain("Running one");
    expect(out).not.toContain("Paused one");
    expect(out).not.toContain("Cancelled one");
    const weekly = weeklyCheckin({ day, statuses: st, tasks: [T({ title: "Cancelled one", client: ZW, status: "cancelled", start_date: day })] });
    expect(weekly).not.toContain("Cancelled one");
  });
  it("drops tasks whose done / preview-sent date is before the check-in day", () => {
    const out = dailyCheckin({ day, statuses: S, clients: [ZW], tasks: [
      T({ title: "Sent yesterday", client: ZW, status: "preview_sent", done_date: "2026-12-09" }),
      T({ title: "Done yesterday", client: ZW, status: "done", done_date: "2026-12-09" }),
      T({ title: "Reopened but dated", client: ZW, status: "in_progress", done_date: "2026-12-08" }),
      T({ title: "Sent today", client: ZW, status: "preview_sent", done_date: day }),
    ] });
    expect(out).toContain("Sent today");
    expect(out).not.toContain("Sent yesterday");
    expect(out).not.toContain("Done yesterday");
    expect(out).not.toContain("Reopened but dated");
  });
});

describe("confirmation status", () => {
  it("removes the deadline and stays out of the daily list; working statuses ask for one", () => {
    const c = S.find((x) => x.id === "confirmation")!;
    expect(c.clearsDeadline).toBe(true);
    expect(c.inDaily).toBe(false);
    expect(S.find((x) => x.id === "in_progress")!.asksDeadline).toBe(true);
  });
});

import { ACTIVE_FILTER, shownByDefault, DEFAULT_STATUSES as STATUSES_FOR_VIS } from "../src/lib/workcfg";
describe("task list visibility", () => {
  const today = "2026-12-10", start = Date.UTC(2026, 11, 9, 18, 30);
  const t = (status: string, done_date: string | null = null, completed_at: number | null = null) => ({ status, done_date, completed_at });
  it("shows open tasks, including Hold, Paused and Preview/Message Sent", () => {
    for (const s of ["in_progress", "hold", "paused", "preview_sent", "message_sent", "confirmation"]) expect(shownByDefault(t(s, "2026-12-01"), STATUSES_FOR_VIS, today, start)).toBe(true);
  });
  it("shows Done only when done today", () => {
    expect(shownByDefault(t("done", today), STATUSES_FOR_VIS, today, start)).toBe(true);
    expect(shownByDefault(t("done", "2026-12-09"), STATUSES_FOR_VIS, today, start)).toBe(false);
  });
  it("never shows Cancelled", () => expect(shownByDefault(t("cancelled"), STATUSES_FOR_VIS, today, start)).toBe(false));
  it("Active filter has the six statuses", () => expect(ACTIVE_FILTER.sort()).toEqual(["confirmation", "in_progress", "message_sent", "paused", "preview_sent", "to_be_started"]));
});
