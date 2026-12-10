// Parses the "WORK STATUS" Google Sheet (exported as .xlsx) into plain import records.
// Pure: no DB access, so it is unit-tested. The server side (lib/server/sheetimport.ts) writes them.
import { DEFAULT_STATUSES, type Team } from "./workcfg";

export type Cell = string | number | Date | null | undefined;
export type SheetRows = Cell[][];

export type ImportTask = {
  team: Team; code: string; title: string; status: string; pending: string; images: number | null;
  doneDate: string | null; startDate: string | null; assignees: string[]; kind: "task" | "conversion"; row: number;
};
export type ImportArchive = { day: string; team: Team; text: string; remarks: string };
export type ImportDaily = { code: string; title: string; assignees: string[]; kind: "task" | "conversion" };
export type ImportPlan = { tasks: ImportTask[]; archives: ImportArchive[]; daily: ImportDaily[]; people: string[]; codes: string[]; warnings: string[] };

const str = (c: Cell) => (c instanceof Date ? isoDay(c) : c == null ? "" : String(c)).trim();

function isoDay(d: Date) {
  // exceljs gives dates as UTC midnight of the sheet's date
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

/** "05/12/2026", "5/12/26", Date, or a sheet serial number → "2026-12-05". Day first, as the sheet uses. */
export function parseDay(c: Cell): string | null {
  if (c instanceof Date) return isNaN(+c) ? null : isoDay(c);
  if (typeof c === "number" && c > 20000 && c < 80000) return isoDay(new Date(Math.round((c - 25569) * 86400000)));
  const s = str(c);
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const mo = Number(m[2]), d = Number(m[1]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** "Anil Sir, Simar Ma'am" → ["Anil", "Simar"] */
export function parsePeople(c: Cell): string[] {
  return str(c).split(/[,&/\n]+| and /i)
    .map((n) => n.replace(/\b(sir|ma'?am|mam|madam|ji)\b\.?/gi, "").replace(/\s+/g, " ").trim())
    .filter((n) => n && n.length <= 60 && !/^(-|na|n\/a|none)$/i.test(n));
}

const STATUS_BY_LABEL = new Map(DEFAULT_STATUSES.map((s) => [s.label.toLowerCase(), s.id]));
STATUS_BY_LABEL.set("to be start", "to_be_started");
STATUS_BY_LABEL.set("not started", "to_be_started");
STATUS_BY_LABEL.set("completed", "done");
STATUS_BY_LABEL.set("on hold", "hold");
STATUS_BY_LABEL.set("under updation", "under_updation");
STATUS_BY_LABEL.set("updation", "under_updation");

export function parseStatus(c: Cell): string {
  const s = str(c).toLowerCase().replace(/\s+/g, " ");
  return STATUS_BY_LABEL.get(s) ?? (s ? (STATUS_BY_LABEL.get(s.replace(/s$/, "")) ?? "to_be_started") : "to_be_started");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** Find the header row (within the first 10) and map wanted column names to indexes. */
function headerMap(rows: SheetRows, wanted: Record<string, string[]>): { row: number; cols: Record<string, number> } | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const cells = (rows[r] ?? []).map((c) => norm(str(c)));
    const cols: Record<string, number> = {};
    for (const [k, names] of Object.entries(wanted)) {
      const i = cells.findIndex((c) => names.some((n) => c === norm(n)));
      if (i >= 0) cols[k] = i;
    }
    if (Object.keys(cols).length >= 3) return { row: r, cols };
  }
  return null;
}

const TASK_COLS = {
  client: ["Client Name", "Client"], task: ["Task", "Task Name"], status: ["Status"], pending: ["Pending", "Remarks"],
  done: ["Done Date", "Completed Date"], assigned: ["Assigned to", "Assigned"], start: ["Start Date", "Started"],
};

export function parseTeamSheet(team: Team, rows: SheetRows, warnings: string[]): ImportTask[] {
  const h = headerMap(rows, TASK_COLS);
  if (!h) { warnings.push(`${team}: couldn't find the header row (Client Name / Task / Status)`); return []; }
  const out: ImportTask[] = [];
  let lastCode = "";
  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const get = (k: string) => (h.cols[k] === undefined ? null : row[h.cols[k]]);
    const title = str(get("task"));
    if (!title) continue;
    const code = (str(get("client")) || lastCode).toUpperCase();
    lastCode = code;
    const pendingRaw = str(get("pending"));
    let images: number | null = null;
    let pending = pendingRaw;
    if (team === "GD") {
      const m = pendingRaw.match(/^(\d{1,4})\b\s*(.*)$/);
      if (m) { images = Number(m[1]); pending = m[2].trim(); }
    }
    const status = parseStatus(get("status"));
    out.push({
      team, code: code || "ADD", title: title.slice(0, 300), status, pending: pending.slice(0, 500), images,
      doneDate: parseDay(get("done")), startDate: parseDay(get("start")), assignees: parsePeople(get("assigned")),
      kind: code === "CON" ? "conversion" : "task", row: r + 1,
    });
  }
  return out;
}

export function parseMasterSheet(rows: SheetRows, warnings: string[]): ImportArchive[] {
  const h = headerMap(rows, {
    date: ["Date"], sd: ["SD Checkins", "SD Check-ins"], sdr: ["SD Remarks"], cro: ["CRO Checkins", "CRO Check-ins"], cror: ["CRO Remarks"],
    gd: ["GD Checkins", "GD Check-ins"], gdr: ["GD Remarks"],
  });
  if (!h) { warnings.push("Master Sheet: couldn't find the header row (Date / SD Checkins …)"); return []; }
  const out: ImportArchive[] = [];
  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const day = parseDay(row[h.cols.date]);
    if (!day) continue;
    const pairs: [Team, string, string][] = [["SD", "sd", "sdr"], ["CRO", "cro", "cror"], ["GD", "gd", "gdr"]];
    for (const [team, t, rm] of pairs) {
      const text = h.cols[t] === undefined ? "" : str(row[h.cols[t]]);
      const remarks = h.cols[rm] === undefined ? "" : str(row[h.cols[rm]]);
      if (text || remarks) out.push({ day, team, text, remarks });
    }
  }
  return out;
}

export function parseDailySheet(rows: SheetRows, warnings: string[]): ImportDaily[] {
  const h = headerMap(rows, { client: ["Client", "Client Name"], task: ["Task"], assigned: ["Assigned To", "Assigned"] });
  if (!h) { warnings.push("Daily Tasks: couldn't find the header row (Client / Task / Assigned To)"); return []; }
  const out: ImportDaily[] = [];
  for (let r = h.row + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const title = str(row[h.cols.task]);
    if (!title) continue;
    const code = str(row[h.cols.client]).toUpperCase() || "ADD";
    out.push({ code, title, assignees: parsePeople(h.cols.assigned === undefined ? "" : row[h.cols.assigned]), kind: code === "CON" || /conversion/i.test(title) ? "conversion" : "task" });
  }
  return out;
}

/** Whole workbook: sheet name → rows. */
export function planImport(sheets: Record<string, SheetRows>): ImportPlan {
  const warnings: string[] = [];
  const find = (...names: string[]) => Object.keys(sheets).find((k) => names.some((n) => norm(k) === norm(n)));
  const tasks: ImportTask[] = [];
  for (const team of ["SD", "CRO", "GD"] as Team[]) {
    const k = find(`${team} Checkins`, `${team} Check-ins`, `${team} Checkin`, team);
    if (k) tasks.push(...parseTeamSheet(team, sheets[k], warnings));
    else warnings.push(`No “${team} Checkins” tab found`);
  }
  const mk = find("Master Sheet", "Master");
  const archives = mk ? parseMasterSheet(sheets[mk], warnings) : [];
  if (!mk) warnings.push("No “Master Sheet” tab found — no check-in history imported");
  const dk = find("Daily Tasks", "Daily");
  const daily = dk ? parseDailySheet(sheets[dk], warnings) : [];
  const people = [...new Set([...tasks.flatMap((t) => t.assignees), ...daily.flatMap((d) => d.assignees)])].sort();
  const codes = [...new Set([...tasks.map((t) => t.code), ...daily.map((d) => d.code)])].filter((c) => c !== "CON").sort();
  return { tasks, archives, daily, people, codes, warnings };
}
