"use server";
import { undoable } from "@/lib/undoable";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { all, get, now, run, tx, uid } from "@/lib/db";
import { requirePageLevel } from "@/lib/access";
import { indexDoc } from "@/lib/search";
import { logActivity } from "@/lib/activity";
import { record, recordRemoved } from "@/lib/changes";
import { parseCsv } from "@/lib/csv";
import { checkFormula } from "@/lib/formula";
import type { PropType, Property, ViewConfig, ViewType } from "@/lib/dbtypes";
import { loadDatabase } from "@/lib/server/database";

const refresh = () => revalidatePath("/", "layout");

function dbOfRow(rowId: string) {
  const r = get<{ parent_id: string; kind: string; title: string }>("SELECT parent_id, kind, title FROM pages WHERE id = ?", rowId);
  if (!r || r.kind !== "row") throw new Error("Row not found");
  return r;
}

async function editor(dbId: string) {
  const me = await requireMe();
  requirePageLevel(dbId, me, "edit");
  const locked = get<{ locked: number }>("SELECT locked FROM pages WHERE id = ?", dbId)?.locked;
  if (locked) throw new Error("This database is locked");
  return me;
}

async function addProperty__impl(dbId: string, type: PropType, name?: string) {
  await editor(dbId);
  const id = uid();
  const pos = (get<{ p: number }>("SELECT coalesce(max(position),0) AS p FROM db_properties WHERE database_id = ?", dbId)?.p ?? 0) + 1;
  const config: Property["config"] = {};
  if (type === "status") config.options = [
    { id: uid(), name: "Not started", color: "gray", group: "todo" }, { id: uid(), name: "In progress", color: "blue", group: "in_progress" }, { id: uid(), name: "Done", color: "green", group: "complete" },
  ];
  if (type === "select" || type === "multi_select") config.options = [];
  if (type === "formula") config.expression = "";
  const label = name || ({ created_time: "Created", created_by: "Created by", edited_time: "Last edited", edited_by: "Last edited by", unique_id: "ID" } as Record<string, string>)[type] || type.replace("_", "-").replace(/^./, (c) => c.toUpperCase());
  run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", id, dbId, label, type, JSON.stringify(config), pos);
  refresh();
  return id;
}

async function updateProperty__impl(propId: string, patch: { name?: string; type?: PropType; config?: Property["config"] }) {
  const p = get<any>("SELECT * FROM db_properties WHERE id = ?", propId);
  if (!p) throw new Error("Property not found");
  await editor(p.database_id);
  if (patch.config?.expression !== undefined) {
    const err = checkFormula(patch.config.expression);
    if (err && patch.config.expression.trim()) throw new Error(`Formula: ${err}`);
  }
  const config = patch.config ? { ...JSON.parse(p.config || "{}"), ...patch.config } : JSON.parse(p.config || "{}");
  if (patch.type && patch.type !== p.type) {
    // convert existing values where it's simple, otherwise clear
    const cells = all<{ row_id: string; value: string }>("SELECT row_id, value FROM db_cells WHERE property_id = ?", propId);
    for (const c of cells) {
      let v: any = JSON.parse(c.value);
      const asText = Array.isArray(v) ? v.join(", ") : typeof v === "object" && v ? v.start ?? "" : String(v ?? "");
      let nv: any = null;
      if (["text", "url", "email", "phone"].includes(patch.type)) nv = ["select", "status"].includes(p.type) ? config.options?.find((o: any) => o.id === v)?.name ?? "" : asText;
      else if (patch.type === "number") nv = Number(asText) || null;
      else if (patch.type === "checkbox") nv = !!v;
      else if ((patch.type === "select" || patch.type === "multi_select") && (p.type === "select" || p.type === "multi_select" || p.type === "status")) nv = patch.type === "multi_select" ? (Array.isArray(v) ? v : [v]) : Array.isArray(v) ? v[0] : v;
      if (nv === null || nv === "") run("DELETE FROM db_cells WHERE row_id = ? AND property_id = ?", c.row_id, propId);
      else run("UPDATE db_cells SET value = ? WHERE row_id = ? AND property_id = ?", JSON.stringify(nv), c.row_id, propId);
    }
    if ((patch.type === "select" || patch.type === "multi_select" || patch.type === "status") && !config.options) config.options = [];
  }
  run("UPDATE db_properties SET name = ?, type = ?, config = ? WHERE id = ?", (patch.name ?? p.name).slice(0, 100) || p.name, patch.type ?? p.type, JSON.stringify(config), propId);
  refresh();
}

async function deleteProperty__impl(propId: string) {
  const p = get<any>("SELECT * FROM db_properties WHERE id = ?", propId);
  if (!p) return;
  const me = await editor(p.database_id);
  recordRemoved(me.id, `db_properties:${propId}`, `“${p.name}” column`, [{ table: "db_properties", row: p }, ...all<any>("SELECT * FROM db_cells WHERE property_id = ?", propId).map((row) => ({ table: "db_cells", row }))]);
  tx(() => {
    run("DELETE FROM db_cells WHERE property_id = ?", propId);
    run("DELETE FROM db_properties WHERE id = ?", propId);
  });
  refresh();
}

async function moveProperty__impl(propId: string, beforeId: string | null) {
  const p = get<any>("SELECT * FROM db_properties WHERE id = ?", propId);
  if (!p) return;
  await editor(p.database_id);
  const list = all<{ id: string; position: number }>("SELECT id, position FROM db_properties WHERE database_id = ? AND id != ? ORDER BY position", p.database_id, propId);
  const idx = beforeId ? list.findIndex((x) => x.id === beforeId) : -1;
  const pos = idx === -1 ? (list.at(-1)?.position ?? 0) + 1 : idx === 0 ? list[0].position - 1 : (list[idx - 1].position + list[idx].position) / 2;
  run("UPDATE db_properties SET position = ? WHERE id = ?", pos, propId);
  refresh();
}

async function addRow__impl(dbId: string, title = "", cells: Record<string, any> = {}) {
  const me = await editor(dbId);
  const id = uid();
  const t = now();
  const pos = (get<{ p: number }>("SELECT coalesce(max(position),0) AS p FROM pages WHERE parent_id = ?", dbId)?.p ?? 0) + 1;
  tx(() => {
    run(`INSERT INTO pages (id, parent_id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id, dbId, "row", title.slice(0, 300), "workspace", me.id, pos, me.id, t, me.id, t);
    for (const [k, v] of Object.entries(cells)) if (v !== undefined && v !== null) run("INSERT INTO db_cells (row_id, property_id, value) VALUES (?,?,?)", id, k, JSON.stringify(v));
  });
  indexDoc("row", id, title, "");
  refresh();
  return id;
}

async function updateRowTitle__impl(rowId: string, title: string) {
  const r = dbOfRow(rowId);
  const me = await editor(r.parent_id);
  run("UPDATE pages SET title = ?, updated_at = ?, updated_by = ? WHERE id = ?", title.slice(0, 300), now(), me.id, rowId);
  record(me.id, "page", rowId, "title", r.title, title.slice(0, 300));
  indexDoc("row", rowId, title, get<{ text: string }>("SELECT text FROM docs WHERE name = ?", `page:${rowId}`)?.text ?? "");
  refresh();
}

async function setCell__impl(rowId: string, propId: string, value: any) {
  const r = dbOfRow(rowId);
  const me = await editor(r.parent_id);
  const p = get<{ database_id: string; type: string }>("SELECT database_id, type FROM db_properties WHERE id = ?", propId);
  if (!p || p.database_id !== r.parent_id) throw new Error("Property not found");
  const was = get<{ value: string }>("SELECT value FROM db_cells WHERE row_id = ? AND property_id = ?", rowId, propId)?.value;
  const empty = value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length);
  if (empty) run("DELETE FROM db_cells WHERE row_id = ? AND property_id = ?", rowId, propId);
  else run("INSERT INTO db_cells (row_id, property_id, value) VALUES (?,?,?) ON CONFLICT DO UPDATE SET value = excluded.value", rowId, propId, JSON.stringify(value));
  run("UPDATE pages SET updated_at = ?, updated_by = ? WHERE id = ?", now(), me.id, rowId);
  record(me.id, "page", rowId, `cell:${propId}`, was ? JSON.parse(was) : null, empty ? null : value);
  refresh();
}

async function addSelectOption__impl(propId: string, name: string, color: string) {
  const p = get<any>("SELECT * FROM db_properties WHERE id = ?", propId);
  if (!p) throw new Error("Property not found");
  await editor(p.database_id);
  const cfg = JSON.parse(p.config || "{}");
  const existing = (cfg.options ?? []).find((o: any) => o.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing.id as string;
  const id = uid();
  cfg.options = [...(cfg.options ?? []), { id, name: name.slice(0, 100), color, ...(p.type === "status" ? { group: "todo" } : {}) }];
  run("UPDATE db_properties SET config = ? WHERE id = ?", JSON.stringify(cfg), propId);
  refresh();
  return id;
}

async function deleteRows__impl(rowIds: string[]) {
  if (!rowIds.length) return;
  const r = dbOfRow(rowIds[0]);
  const me = await editor(r.parent_id);
  for (const id of rowIds) {
    if (dbOfRow(id).parent_id !== r.parent_id) continue;
    run("UPDATE pages SET trashed_at = ?, trashed_by = ? WHERE id = ?", now(), me.id, id);
    record(me.id, "page", id, "trashed", false, true);
  }
  refresh();
}

async function duplicateRow__impl(rowId: string) {
  const r = dbOfRow(rowId);
  await editor(r.parent_id);
  const cells = Object.fromEntries(all<{ property_id: string; value: string }>("SELECT property_id, value FROM db_cells WHERE row_id = ?", rowId).map((c) => [c.property_id, JSON.parse(c.value)]));
  return addRow(r.parent_id, `${r.title} (copy)`, cells);
}

async function addView__impl(dbId: string, type: ViewType, name?: string) {
  await editor(dbId);
  const id = uid();
  const pos = (get<{ p: number }>("SELECT coalesce(max(position),0) AS p FROM db_views WHERE database_id = ?", dbId)?.p ?? 0) + 1;
  const props = all<{ id: string; type: string }>("SELECT id, type FROM db_properties WHERE database_id = ? ORDER BY position", dbId);
  const cfg: ViewConfig = {};
  if (type === "board") cfg.groupBy = props.find((p) => p.type === "status")?.id ?? props.find((p) => p.type === "select")?.id ?? null;
  if (type === "calendar" || type === "timeline") cfg.dateProp = props.find((p) => p.type === "date")?.id ?? null;
  if (type === "chart") { cfg.groupBy = props.find((p) => ["status", "select", "person"].includes(p.type))?.id ?? null; cfg.chartType = "bar"; }
  run("INSERT INTO db_views (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", id, dbId, (name || type[0].toUpperCase() + type.slice(1)).slice(0, 60), type, JSON.stringify(cfg), pos);
  refresh();
  return id;
}

async function updateView__impl(viewId: string, patch: { name?: string; config?: ViewConfig; type?: ViewType }) {
  const v = get<any>("SELECT * FROM db_views WHERE id = ?", viewId);
  if (!v) throw new Error("View not found");
  await editor(v.database_id);
  const cfg = patch.config ? { ...JSON.parse(v.config || "{}"), ...patch.config } : JSON.parse(v.config || "{}");
  run("UPDATE db_views SET name = ?, type = ?, config = ? WHERE id = ?", (patch.name ?? v.name).slice(0, 60) || v.name, patch.type ?? v.type, JSON.stringify(cfg), viewId);
  refresh();
}

async function deleteView__impl(viewId: string) {
  const v = get<any>("SELECT * FROM db_views WHERE id = ?", viewId);
  if (!v) return;
  const me = await editor(v.database_id);
  const n = get<{ n: number }>("SELECT count(*) AS n FROM db_views WHERE database_id = ?", v.database_id)?.n ?? 0;
  if (n <= 1) throw new Error("A database needs at least one view");
  recordRemoved(me.id, `db_views:${viewId}`, `“${v.name}” view`, [{ table: "db_views", row: v }]);
  run("DELETE FROM db_views WHERE id = ?", viewId);
  refresh();
}

async function importCsv__impl(dbId: string, csv: string) {
  const me = await editor(dbId);
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error("CSV needs a header row and at least one data row");
  const [header, ...data] = rows;
  const props = all<{ id: string; name: string; type: string; config: string }>("SELECT id, name, type, config FROM db_properties WHERE database_id = ?", dbId);
  const titleIdx = 0;
  const map: (string | null)[] = [];
  for (let i = 0; i < header.length; i++) {
    if (i === titleIdx) { map.push(null); continue; }
    let p = props.find((x) => x.name.toLowerCase() === header[i].trim().toLowerCase());
    if (!p) {
      const id = uid();
      run("INSERT INTO db_properties (id, database_id, name, type, config, position) VALUES (?,?,?,?,?,?)", id, dbId, header[i].trim() || `Column ${i + 1}`, "text", "{}", 100 + i);
      p = { id, name: header[i], type: "text", config: "{}" };
      props.push(p);
    }
    map.push(p.id);
  }
  tx(() => {
    const t = now();
    data.forEach((cols, ri) => {
      if (!cols.some((c) => c.trim())) return;
      const id = uid();
      run(`INSERT INTO pages (id, parent_id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        id, dbId, "row", (cols[titleIdx] ?? "").slice(0, 300), "workspace", me.id, t + ri, me.id, t + ri, me.id, t + ri);
      cols.forEach((val, ci) => {
        const pid = map[ci];
        if (!pid || !val.trim()) return;
        const p = props.find((x) => x.id === pid)!;
        let v: any = val.trim();
        if (p.type === "number") v = Number(v.replace(/[,₹$]/g, "")) || null;
        else if (p.type === "checkbox") v = /^(yes|true|1|x|✓)$/i.test(v);
        else if (p.type === "date") v = /^\d{4}-\d{2}-\d{2}/.test(v) ? { start: v.slice(0, 10) } : null;
        else if (p.type === "select" || p.type === "status" || p.type === "multi_select") {
          const cfg = JSON.parse(p.config || "{}");
          cfg.options = cfg.options ?? [];
          const names = p.type === "multi_select" ? v.split(/\s*,\s*/) : [v];
          const ids = names.map((nm: string) => {
            let o = cfg.options.find((x: any) => x.name.toLowerCase() === nm.toLowerCase());
            if (!o) { o = { id: uid(), name: nm, color: "default" }; cfg.options.push(o); }
            return o.id;
          });
          p.config = JSON.stringify(cfg);
          run("UPDATE db_properties SET config = ? WHERE id = ?", p.config, p.id);
          v = p.type === "multi_select" ? ids : ids[0];
        }
        if (v !== null) run("INSERT INTO db_cells (row_id, property_id, value) VALUES (?,?,?)", id, pid, JSON.stringify(v));
      });
      indexDoc("row", id, cols[titleIdx] ?? "", "");
    });
  });
  logActivity(me.id, "page.edited", { pageId: dbId, summary: `Imported ${data.length} rows` });
  refresh();
  return data.length;
}

async function rowPicker__impl(dbId: string, q: string) {
  const me = await requireMe();
  const db = loadDatabase(dbId, me);
  if (!db) return [];
  return db.rows.filter((r) => (r.title || "Untitled").toLowerCase().includes(q.toLowerCase())).slice(0, 30).map((r) => ({ id: r.id, title: r.title || "Untitled" }));
}

async function listDatabases__impl() {
  await requireMe();
  return all<{ id: string; title: string; icon: string | null }>("SELECT id, title, icon FROM pages WHERE kind = 'database' AND trashed_at IS NULL ORDER BY title");
}

export const addProperty = undoable(addProperty__impl);
export const updateProperty = undoable(updateProperty__impl);
export const deleteProperty = undoable(deleteProperty__impl);
export const moveProperty = undoable(moveProperty__impl);
export const addRow = undoable(addRow__impl);
export const updateRowTitle = undoable(updateRowTitle__impl);
export const setCell = undoable(setCell__impl);
export const addSelectOption = undoable(addSelectOption__impl);
export const deleteRows = undoable(deleteRows__impl);
export const duplicateRow = undoable(duplicateRow__impl);
export const addView = undoable(addView__impl);
export const updateView = undoable(updateView__impl);
export const deleteView = undoable(deleteView__impl);
export const importCsv = undoable(importCsv__impl);
export const rowPicker = undoable(rowPicker__impl);
export const listDatabases = undoable(listDatabases__impl);
