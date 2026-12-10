import ExcelJS from "exceljs";
import { all, get, now, run, tx, uid } from "../db";
import { PALETTE } from "../types";
import { TIMEZONE } from "../config";
import { startOfDay } from "../time";
import { logActivity } from "../activity";
import { indexDoc } from "../search";
import { loadStatuses } from "./workconf";
import { archiveCheckin } from "./checkins";
import { planImport, type ImportPlan, type SheetRows } from "../sheetimport";
import { statusDef, statusesFor } from "../workcfg";

export async function readWorkbook(buf: ArrayBuffer): Promise<Record<string, SheetRows>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const out: Record<string, SheetRows> = {};
  wb.eachSheet((ws) => {
    const rows: SheetRows = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals: any[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        let v: any = cell.value;
        if (v && typeof v === "object" && !(v instanceof Date)) v = v.result ?? v.text ?? (v.richText ? v.richText.map((t: any) => t.text).join("") : String(v));
        vals[col - 1] = v;
      });
      rows[n - 1] = vals;
    });
    out[ws.name] = rows;
  });
  return out;
}

export type ImportSummary = {
  tasks: number; skipped: number; archives: number; daily: number; newPeople: string[]; newClients: string[]; warnings: string[];
};

function personMap(names: string[], dry: boolean, created: string[]): Map<string, string> {
  const users = all<{ id: string; name: string }>("SELECT id, name FROM users");
  const m = new Map<string, string>();
  for (const n of names) {
    const ln = n.toLowerCase();
    const hit = users.find((u) => u.name.toLowerCase() === ln) ?? users.find((u) => u.name.toLowerCase().split(" ")[0] === ln.split(" ")[0]);
    if (hit) { m.set(n, hit.id); continue; }
    created.push(n);
    if (dry) continue;
    const id = uid();
    const count = get<{ n: number }>("SELECT count(*) AS n FROM users")?.n ?? 0;
    run("INSERT INTO users (id, name, color, is_admin, active, created_at) VALUES (?,?,?,0,1,?)", id, n, PALETTE[count % PALETTE.length], now());
    users.push({ id, name: n });
    m.set(n, id);
  }
  return m;
}

function clientMap(codes: string[], dry: boolean, created: string[]): Map<string, string> {
  const clients = all<{ id: string; code: string | null; name: string }>("SELECT id, code, name FROM clients WHERE kind != 'personal'");
  const m = new Map<string, string>();
  for (const code of codes) {
    const hit = clients.find((c) => (c.code ?? "").toUpperCase() === code) ?? clients.find((c) => c.name.toUpperCase() === code);
    if (hit) { m.set(code, hit.id); continue; }
    created.push(code);
    if (dry) continue;
    const id = uid();
    const n = clients.length;
    run("INSERT INTO clients (id, name, color, status, code, kind, sort_order, created_by, created_at, updated_at) VALUES (?,?,?,'active',?,'client',?,NULL,?,?)",
      id, code, PALETTE[n % PALETTE.length], code, 100 + n, now(), now());
    clients.push({ id, code, name: code });
    m.set(code, id);
  }
  return m;
}

/**
 * Writes an import plan. Safe to run twice: a task that already exists (same team, client and title)
 * is skipped, archives only add a version when the text differs, daily tasks are matched by title.
 */
export function applyImport(plan: ImportPlan, adminId: string, dry: boolean): ImportSummary {
  const newPeople: string[] = [], newClients: string[] = [];
  const summary: ImportSummary = { tasks: 0, skipped: 0, archives: 0, daily: 0, newPeople, newClients, warnings: [...plan.warnings] };
  const statuses = loadStatuses();
  const work = () => {
    const people = personMap(plan.people, dry, newPeople);
    // CON rows: "AUJ - Mustard Floral Kaftan daily conversion" → client AUJ
    const conCode = (title: string) => title.match(/^([A-Z]{2,5})\s*-/)?.[1];
    const codes = [...new Set([...plan.codes, ...plan.tasks.filter((t) => t.kind === "conversion").map((t) => conCode(t.title)).filter(Boolean) as string[]])];
    const clients = clientMap(codes, dry, newClients);
    const clientFor = (code: string, title: string) => (code === "CON" ? clients.get(conCode(title) ?? "") : clients.get(code)) ?? "internal-add";
    let number = get<{ n: number }>("SELECT coalesce(max(number),0) AS n FROM tasks")?.n ?? 0;

    for (const t of plan.tasks) {
      const clientId = clientFor(t.code, t.title);
      if (get("SELECT 1 FROM tasks WHERE deleted_at IS NULL AND team = ? AND client_id = ? AND lower(title) = lower(?)", t.team, clientId, t.title)) { summary.skipped++; continue; }
      summary.tasks++;
      if (dry) continue;
      const valid = statusesFor(statuses, t.team).some((s) => s.id === t.status) ? t.status : statusesFor(statuses, t.team)[0].id;
      const def = statusDef(statuses, valid);
      const created = t.startDate ? startOfDay(t.startDate, TIMEZONE) + 10 * 3600_000 : now();
      const changed = t.doneDate ? startOfDay(t.doneDate, TIMEZONE) + 18 * 3600_000 : created;
      const assignees = t.assignees.map((a) => people.get(a)).filter(Boolean) as string[];
      const creator = assignees[0] ?? adminId;
      const id = uid();
      number++;
      run(
        `INSERT INTO tasks (id, number, client_id, title, status, priority, tags, created_by, created_at, updated_at, completed_at, team, kind, pending, images, start_date, done_date, status_changed_at)
         VALUES (?,?,?,?,?,'medium','[]',?,?,?,?,?,?,?,?,?,?,?)`,
        id, number, clientId, t.title, valid, creator, created, changed, def?.kind === "done" ? changed : null,
        t.team, t.kind, t.pending, t.images, t.startDate, def?.setsDoneDate ? t.doneDate : null, changed,
      );
      for (const a of new Set(assignees)) run("INSERT INTO task_assignees (task_id, user_id) VALUES (?,?)", id, a);
      indexDoc("task", id, t.title, t.pending);
    }

    for (const a of plan.archives) {
      summary.archives++;
      if (dry) continue;
      archiveCheckin(a.team, a.day, { source: "import", userId: adminId, text: a.text, remarks: a.remarks });
    }

    for (const d of plan.daily) {
      const title = d.title.slice(0, 300);
      if (get("SELECT 1 FROM daily_templates WHERE lower(title) = lower(?)", title)) continue;
      summary.daily++;
      if (dry) continue;
      const clientId = clientFor(d.code, title);
      const team = d.kind === "conversion" ? "SD" : null;
      run("INSERT INTO daily_templates (id, team, client_id, title, kind, assignees, weekdays, active, created_by, created_at) VALUES (?,?,?,?,?,?,?,1,?,?)",
        uid(), team, clientId, title, d.kind, JSON.stringify(d.assignees.map((a) => people.get(a)).filter(Boolean)), "123456", adminId, now());
    }
    if (!dry) logActivity(adminId, "import.sheet", { summary: `Imported ${summary.tasks} tasks, ${summary.archives} archived check-ins, ${summary.daily} daily tasks` });
  };
  if (dry) work(); else tx(work);
  return summary;
}

export async function importWorkbook(buf: ArrayBuffer, adminId: string, dry: boolean): Promise<ImportSummary> {
  return applyImport(planImport(await readWorkbook(buf)), adminId, dry);
}
