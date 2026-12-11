// Shared (client + server) types and pure logic for Notion-style databases.
import { evaluateFormula } from "./formula";

export type PropType =
  | "title" | "text" | "number" | "select" | "multi_select" | "status" | "date" | "person" | "checkbox"
  | "url" | "email" | "phone" | "formula" | "relation" | "created_time" | "created_by" | "edited_time" | "edited_by" | "unique_id" | "files";

export type SelectOption = { id: string; name: string; color: string; group?: "todo" | "in_progress" | "complete" };

export type Property = {
  id: string;
  name: string;
  type: PropType;
  config: {
    options?: SelectOption[];
    format?: "number" | "comma" | "percent" | "inr" | "usd";
    expression?: string;
    prefix?: string;
    relationDb?: string;
    dateFormat?: "relative" | "full";
  };
  position: number;
};

export type DbRow = {
  id: string; title: string; icon: string | null; number: number;
  created_at: number; created_by: string | null; updated_at: number; updated_by: string | null;
  cells: Record<string, any>;
};

export type FilterRule = { id: string; prop: string; op: string; value?: any };
export type SortRule = { prop: string; dir: "asc" | "desc" };

export type ViewType = "table" | "board" | "list" | "gallery" | "calendar" | "timeline" | "chart";
export type ViewConfig = {
  filters?: FilterRule[];
  filterMode?: "and" | "or";
  sorts?: SortRule[];
  groupBy?: string | null;
  hidden?: string[];
  widths?: Record<string, number>;
  dateProp?: string | null;
  endDateProp?: string | null;
  chartType?: "bar" | "donut";
  cardCover?: boolean;
  wrap?: boolean;
};
export type View = { id: string; name: string; type: ViewType; config: ViewConfig; position: number };

export type DatabaseData = {
  id: string; title: string; icon: string | null;
  properties: Property[]; views: View[]; rows: DbRow[];
  canEdit: boolean; relationTitles: Record<string, Record<string, string>>;
};

export const OPTION_COLORS: Record<string, { bg: string; fg: string }> = {
  default: { bg: "color-mix(in srgb, var(--fg) 13%, transparent)", fg: "inherit" },
  gray: { bg: "color-mix(in srgb, var(--fg) 18%, transparent)", fg: "inherit" },
  brown: { bg: "rgba(140,46,0,0.2)", fg: "inherit" },
  orange: { bg: "rgba(245,93,0,0.2)", fg: "inherit" },
  yellow: { bg: "rgba(233,168,0,0.25)", fg: "inherit" },
  green: { bg: "rgba(0,135,107,0.2)", fg: "inherit" },
  blue: { bg: "rgba(0,120,223,0.2)", fg: "inherit" },
  purple: { bg: "rgba(103,36,222,0.2)", fg: "inherit" },
  pink: { bg: "rgba(221,0,129,0.2)", fg: "inherit" },
  red: { bg: "rgba(255,0,26,0.2)", fg: "inherit" },
};
export const OPTION_COLOR_NAMES = Object.keys(OPTION_COLORS);

export const PROP_TYPES: { id: PropType; label: string }[] = [
  { id: "text", label: "Text" }, { id: "number", label: "Number" }, { id: "select", label: "Select" },
  { id: "multi_select", label: "Multi-select" }, { id: "status", label: "Status" }, { id: "date", label: "Date" },
  { id: "person", label: "Person" }, { id: "checkbox", label: "Checkbox" }, { id: "url", label: "URL" },
  { id: "email", label: "Email" }, { id: "phone", label: "Phone" }, { id: "files", label: "Files & media" },
  { id: "formula", label: "Formula" }, { id: "relation", label: "Relation" },
  { id: "created_time", label: "Created time" }, { id: "created_by", label: "Created by" },
  { id: "edited_time", label: "Last edited time" }, { id: "edited_by", label: "Last edited by" }, { id: "unique_id", label: "ID" },
];

/** Raw value for a property on a row (handles computed props). */
export function cellValue(row: DbRow, p: Property, all?: Property[], users?: Map<string, { name: string }>): any {
  switch (p.type) {
    case "title": return row.title;
    case "created_time": return row.created_at;
    case "edited_time": return row.updated_at;
    case "created_by": return row.created_by;
    case "edited_by": return row.updated_by;
    case "unique_id": return `${p.config.prefix ? p.config.prefix + "-" : ""}${row.number}`;
    case "formula": {
      if (!all) return null;
      try {
        return evaluateFormula(p.config.expression ?? "", (name) => {
          const target = all.find((x) => x.name.toLowerCase() === name.toLowerCase());
          if (!target || target.id === p.id) return null;
          return formulaInput(row, target, all, users);
        });
      } catch (e) {
        return { error: (e as Error).message };
      }
    }
    default: return row.cells[p.id];
  }
}

/** Value as a formula sees it (option names instead of ids, dates as Date). */
function formulaInput(row: DbRow, p: Property, all: Property[], users?: Map<string, { name: string }>): any {
  const v = cellValue(row, p, p.type === "formula" ? all : undefined, users);
  if (v == null) return null;
  switch (p.type) {
    case "select": case "status": return p.config.options?.find((o) => o.id === v)?.name ?? "";
    case "multi_select": return (v as string[]).map((id) => p.config.options?.find((o) => o.id === id)?.name ?? "");
    case "date": return v?.start ? new Date(v.start + "T00:00:00") : null;
    case "created_time": case "edited_time": return new Date(v);
    case "person": return (v as string[]).map((id) => users?.get(id)?.name ?? "");
    case "created_by": case "edited_by": return users?.get(v)?.name ?? "";
    case "files": return (v as any[]).map((f) => f.name);
    default: return v;
  }
}

/** Display text for a cell (for search, CSV export, sorting fallbacks). */
export function cellText(row: DbRow, p: Property, all: Property[], users: Map<string, { name: string }>): string {
  const v = cellValue(row, p, all, users);
  if (v == null || v === "") return "";
  switch (p.type) {
    case "select": case "status": return p.config.options?.find((o) => o.id === v)?.name ?? "";
    case "multi_select": return (v as string[]).map((id) => p.config.options?.find((o) => o.id === id)?.name).filter(Boolean).join(", ");
    case "person": return (v as string[]).map((id) => users.get(id)?.name ?? "").join(", ");
    case "created_by": case "edited_by": return users.get(v)?.name ?? "";
    case "date": return v.end ? `${v.start} → ${v.end}` : v.start ?? "";
    case "created_time": case "edited_time": return new Date(v).toISOString().slice(0, 16).replace("T", " ");
    case "checkbox": return v ? "Yes" : "No";
    case "files": return (v as any[]).map((f) => f.name).join(", ");
    case "relation": return (v as string[]).join(", ");
    case "formula": return typeof v === "object" && v && "error" in v ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? v.join(", ") : String(v);
    default: return String(v);
  }
}

export const FILTER_OPS: Record<string, { id: string; label: string; needsValue: boolean }[]> = {
  text: [
    { id: "contains", label: "contains", needsValue: true }, { id: "not_contains", label: "does not contain", needsValue: true },
    { id: "is", label: "is", needsValue: true }, { id: "is_not", label: "is not", needsValue: true },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  number: [
    { id: "eq", label: "=", needsValue: true }, { id: "neq", label: "≠", needsValue: true }, { id: "gt", label: ">", needsValue: true },
    { id: "lt", label: "<", needsValue: true }, { id: "gte", label: "≥", needsValue: true }, { id: "lte", label: "≤", needsValue: true },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  option: [
    { id: "is", label: "is", needsValue: true }, { id: "is_not", label: "is not", needsValue: true },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  multi: [
    { id: "has", label: "contains", needsValue: true }, { id: "has_not", label: "does not contain", needsValue: true },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  date: [
    { id: "is", label: "is", needsValue: true }, { id: "before", label: "is before", needsValue: true }, { id: "after", label: "is after", needsValue: true },
    { id: "this_week", label: "is this week", needsValue: false }, { id: "past", label: "is in the past", needsValue: false },
    { id: "future", label: "is in the future", needsValue: false },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  checkbox: [{ id: "checked", label: "is checked", needsValue: false }, { id: "unchecked", label: "is not checked", needsValue: false }],
  formula: [
    { id: "contains", label: "contains", needsValue: true }, { id: "is", label: "is", needsValue: true },
    { id: "eq", label: "=", needsValue: true }, { id: "gt", label: ">", needsValue: true }, { id: "lt", label: "<", needsValue: true },
    { id: "gte", label: "≥", needsValue: true }, { id: "lte", label: "≤", needsValue: true },
    { id: "checked", label: "is true", needsValue: false }, { id: "unchecked", label: "is false", needsValue: false },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
  person: [
    { id: "has", label: "contains", needsValue: true }, { id: "has_not", label: "does not contain", needsValue: true }, { id: "me", label: "is me", needsValue: false },
    { id: "empty", label: "is empty", needsValue: false }, { id: "not_empty", label: "is not empty", needsValue: false },
  ],
};

export function filterKind(t: PropType): keyof typeof FILTER_OPS {
  if (t === "number") return "number";
  if (t === "formula") return "formula";
  if (t === "select" || t === "status") return "option";
  if (t === "multi_select") return "multi";
  if (t === "date" || t === "created_time" || t === "edited_time") return "date";
  if (t === "checkbox") return "checkbox";
  if (t === "person" || t === "created_by" || t === "edited_by") return "person";
  return "text";
}

const isEmpty = (v: any) => v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !v.start && !("error" in v));

function toDay(v: any): string | null {
  if (v == null) return null;
  if (typeof v === "number") return new Date(v).toISOString().slice(0, 10);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object" && v.start) return v.start;
  if (typeof v === "string") return v.slice(0, 10);
  return null;
}

export function matchRule(row: DbRow, rule: FilterRule, props: Property[], ctx: { me: string; today: string; users: Map<string, { name: string }> }): boolean {
  const p = props.find((x) => x.id === rule.prop);
  if (!p) return true;
  const raw = cellValue(row, p, props, ctx.users);
  let kind = filterKind(p.type);
  if (kind === "formula") {
    // decide from the computed value and the chosen operator
    if (["eq", "neq", "gt", "lt", "gte", "lte"].includes(rule.op)) kind = "number";
    else if (rule.op === "checked" || rule.op === "unchecked") kind = "checkbox";
    else kind = "text";
  }
  if (rule.op === "empty") return isEmpty(raw);
  if (rule.op === "not_empty") return !isEmpty(raw);
  const val = rule.value;
  switch (kind) {
    case "text": {
      const s = cellText(row, p, props, ctx.users).toLowerCase();
      const q = String(val ?? "").toLowerCase();
      if (rule.op === "contains") return s.includes(q);
      if (rule.op === "not_contains") return !s.includes(q);
      if (rule.op === "is") return s === q;
      if (rule.op === "is_not") return s !== q;
      return true;
    }
    case "number": {
      const n = typeof raw === "number" ? raw : Number(raw);
      const q = Number(val);
      if (raw == null || Number.isNaN(n)) return false;
      return ({ eq: n === q, neq: n !== q, gt: n > q, lt: n < q, gte: n >= q, lte: n <= q } as Record<string, boolean>)[rule.op] ?? true;
    }
    case "option": return rule.op === "is" ? raw === val : raw !== val;
    case "multi": return rule.op === "has" ? (raw ?? []).includes(val) : !(raw ?? []).includes(val);
    case "checkbox": return rule.op === "checked" ? !!raw : !raw;
    case "person": {
      const list: string[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
      if (rule.op === "me") return list.includes(ctx.me);
      return rule.op === "has" ? list.includes(val) : !list.includes(val);
    }
    case "date": {
      const d = toDay(raw);
      if (!d) return false;
      if (rule.op === "is") return d === val;
      if (rule.op === "before") return d < val;
      if (rule.op === "after") return d > val;
      if (rule.op === "past") return d < ctx.today;
      if (rule.op === "future") return d > ctx.today;
      if (rule.op === "this_week") {
        const t = new Date(ctx.today + "T00:00:00Z");
        const start = new Date(t); start.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
        const end = new Date(start); end.setUTCDate(start.getUTCDate() + 7);
        return d >= start.toISOString().slice(0, 10) && d < end.toISOString().slice(0, 10);
      }
      return true;
    }
  }
  return true;
}

export function sortValue(row: DbRow, p: Property, props: Property[], users: Map<string, { name: string }>): string | number {
  const v = cellValue(row, p, props, users);
  if (v == null) return "";
  if (p.type === "number" || p.type === "created_time" || p.type === "edited_time") return typeof v === "number" ? v : Number(v) || 0;
  if (p.type === "select" || p.type === "status") return p.config.options?.findIndex((o) => o.id === v) ?? 0;
  if (p.type === "checkbox") return v ? 1 : 0;
  if (p.type === "date") return v.start ?? "";
  if (p.type === "unique_id") return row.number;
  if (p.type === "formula" && typeof v === "number") return v;
  return cellText(row, p, props, users).toLowerCase();
}

export function applyView(rows: DbRow[], props: Property[], cfg: ViewConfig, ctx: { me: string; today: string; users: Map<string, { name: string }>; search?: string }): DbRow[] {
  let out = rows;
  const filters = cfg.filters?.filter((f) => f.prop) ?? [];
  if (filters.length) {
    out = out.filter((r) => (cfg.filterMode === "or" ? filters.some((f) => matchRule(r, f, props, ctx)) : filters.every((f) => matchRule(r, f, props, ctx))));
  }
  if (ctx.search) {
    const q = ctx.search.toLowerCase();
    out = out.filter((r) => r.title.toLowerCase().includes(q) || props.some((p) => cellText(r, p, props, ctx.users).toLowerCase().includes(q)));
  }
  const sorts = cfg.sorts?.filter((s) => props.some((p) => p.id === s.prop)) ?? [];
  if (sorts.length) {
    out = [...out].sort((a, b) => {
      for (const s of sorts) {
        const p = props.find((x) => x.id === s.prop)!;
        const va = sortValue(a, p, props, ctx.users), vb = sortValue(b, p, props, ctx.users);
        if (va === vb) continue;
        if (va === "") return 1;
        if (vb === "") return -1;
        const c = va < vb ? -1 : 1;
        return s.dir === "asc" ? c : -c;
      }
      return 0;
    });
  }
  return out;
}

/** Groups for board/grouped views. */
export function groupRows(rows: DbRow[], p: Property | undefined, users: { id: string; name: string }[]) {
  if (!p) return [{ key: "__all", label: "", color: "default", rows }];
  if (p.type === "select" || p.type === "status") {
    const groups = (p.config.options ?? []).map((o) => ({ key: o.id, label: o.name, color: o.color, rows: rows.filter((r) => r.cells[p.id] === o.id) }));
    const none = rows.filter((r) => !r.cells[p.id] || !(p.config.options ?? []).some((o) => o.id === r.cells[p.id]));
    return [{ key: "__none", label: `No ${p.name}`, color: "default", rows: none }, ...groups];
  }
  if (p.type === "multi_select") {
    const groups = (p.config.options ?? []).map((o) => ({ key: o.id, label: o.name, color: o.color, rows: rows.filter((r) => (r.cells[p.id] ?? []).includes(o.id)) }));
    return [{ key: "__none", label: `No ${p.name}`, color: "default", rows: rows.filter((r) => !(r.cells[p.id] ?? []).length) }, ...groups];
  }
  if (p.type === "person") {
    const ids = new Set<string>();
    rows.forEach((r) => (r.cells[p.id] ?? []).forEach((id: string) => ids.add(id)));
    return [
      { key: "__none", label: "No one", color: "default", rows: rows.filter((r) => !(r.cells[p.id] ?? []).length) },
      ...[...ids].map((id) => ({ key: id, label: users.find((u) => u.id === id)?.name ?? "Unknown", color: "default", rows: rows.filter((r) => (r.cells[p.id] ?? []).includes(id)) })),
    ];
  }
  if (p.type === "checkbox") {
    return [
      { key: "true", label: "Checked", color: "green", rows: rows.filter((r) => !!r.cells[p.id]) },
      { key: "false", label: "Unchecked", color: "default", rows: rows.filter((r) => !r.cells[p.id]) },
    ];
  }
  const map = new Map<string, DbRow[]>();
  for (const r of rows) {
    const k = String(r.cells[p.id]?.start ?? r.cells[p.id] ?? "") || "__none";
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(r);
  }
  return [...map.entries()].map(([k, rs]) => ({ key: k, label: k === "__none" ? `No ${p.name}` : k, color: "default", rows: rs }));
}

/** Cell values a new row should get so it lands in the current group / passes simple "is" filters. */
export function defaultsForNewRow(cfg: ViewConfig, props: Property[], group?: { prop: string; key: string }, me?: string) {
  const cells: Record<string, any> = {};
  for (const f of cfg.filters ?? []) {
    const p = props.find((x) => x.id === f.prop);
    if (!p) continue;
    if ((p.type === "select" || p.type === "status") && f.op === "is") cells[p.id] = f.value;
    if (p.type === "multi_select" && f.op === "has") cells[p.id] = [f.value];
    if (p.type === "person" && f.op === "me" && me) cells[p.id] = [me];
    if (p.type === "person" && f.op === "has") cells[p.id] = [f.value];
    if (p.type === "checkbox" && f.op === "checked") cells[p.id] = true;
  }
  if (group && group.key !== "__none" && group.key !== "__all") {
    const p = props.find((x) => x.id === group.prop);
    if (p?.type === "select" || p?.type === "status") cells[p.id] = group.key;
    if (p?.type === "multi_select") cells[p.id] = [group.key];
    if (p?.type === "person") cells[p.id] = [group.key];
    if (p?.type === "checkbox") cells[p.id] = group.key === "true";
  }
  return cells;
}

export function formatNumber(v: any, format?: Property["config"]["format"]) {
  if (v == null || v === "") return "";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  switch (format) {
    case "comma": return n.toLocaleString("en-IN");
    case "percent": return `${(n * 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
    case "inr": return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
    case "usd": return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    default: return String(n);
  }
}
