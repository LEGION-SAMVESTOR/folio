import "server-only";
import { all, get } from "../db";
import { atLeast, pageLevel } from "../access";
import type { DatabaseData, DbRow, Property, View } from "../dbtypes";
import type { User } from "../types";

export function rowNumbers(dbId: string): Map<string, number> {
  const ids = all<{ id: string }>("SELECT id FROM pages WHERE parent_id = ? AND kind = 'row' ORDER BY created_at, id", dbId);
  return new Map(ids.map((r, i) => [r.id, i + 1]));
}

export function loadProperties(dbId: string): Property[] {
  return all<any>("SELECT * FROM db_properties WHERE database_id = ? ORDER BY position", dbId).map((p) => ({ ...p, config: JSON.parse(p.config || "{}") }));
}

export function loadDatabase(dbId: string, me: Pick<User, "id" | "is_admin">, onlyRow?: string): DatabaseData | null {
  const page = get<{ id: string; title: string; icon: string | null; kind: string; locked: number }>("SELECT id, title, icon, kind, locked FROM pages WHERE id = ?", dbId);
  if (!page || page.kind !== "database") return null;
  const lvl = pageLevel(dbId, me);
  if (!atLeast(lvl, "view")) return null;
  const properties = loadProperties(dbId);
  const views: View[] = all<any>("SELECT * FROM db_views WHERE database_id = ? ORDER BY position", dbId).map((v) => ({ ...v, config: JSON.parse(v.config || "{}") }));
  const numbers = rowNumbers(dbId);
  const rowsRaw = all<any>(
    `SELECT id, title, icon, created_at, created_by, updated_at, updated_by FROM pages
     WHERE parent_id = ? AND kind = 'row' AND trashed_at IS NULL ${onlyRow ? "AND id = ?" : ""} ORDER BY position, created_at`,
    ...(onlyRow ? [dbId, onlyRow] : [dbId]),
  );
  const cells = all<{ row_id: string; property_id: string; value: string }>(
    `SELECT c.row_id, c.property_id, c.value FROM db_cells c JOIN pages p ON p.id = c.row_id WHERE p.parent_id = ? ${onlyRow ? "AND p.id = ?" : ""}`,
    ...(onlyRow ? [dbId, onlyRow] : [dbId]),
  );
  const byRow = new Map<string, Record<string, any>>();
  for (const c of cells) {
    if (!byRow.has(c.row_id)) byRow.set(c.row_id, {});
    try { byRow.get(c.row_id)![c.property_id] = JSON.parse(c.value); } catch { /* skip */ }
  }
  const rows: DbRow[] = rowsRaw.map((r) => ({ ...r, number: numbers.get(r.id) ?? 0, cells: byRow.get(r.id) ?? {} }));
  // titles for relation targets
  const relationTitles: Record<string, Record<string, string>> = {};
  for (const p of properties.filter((x) => x.type === "relation" && x.config.relationDb)) {
    relationTitles[p.id] = Object.fromEntries(
      all<{ id: string; title: string }>("SELECT id, title FROM pages WHERE parent_id = ? AND kind = 'row' AND trashed_at IS NULL", p.config.relationDb!).map((r) => [r.id, r.title || "Untitled"]),
    );
  }
  return { id: dbId, title: page.title, icon: page.icon, properties, views, rows, canEdit: atLeast(lvl, "edit") && !page.locked, relationTitles };
}
