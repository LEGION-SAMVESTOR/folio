// Reads a Notion "Markdown & CSV" export and works out which notes, notebooks and topics are in it.
// Nothing here touches the database, so it can be tested on its own.
import path from "node:path";
import JSZip from "jszip";
import { parseCsv } from "./csv";
import type { NoteStatus } from "./types";

const MAX_BYTES = 600 * 1024 * 1024;
const MAX_FILES = 20_000;

export type Files = Map<string, Buffer>;

/** Unpacks the export, including the zips inside it that Notion makes for large ones. */
export async function unzip(buf: ArrayBuffer | Buffer): Promise<Files> {
  const out: Files = new Map();
  let total = 0;
  const walk = async (data: ArrayBuffer | Buffer, depth: number) => {
    const zip = await JSZip.loadAsync(data).catch(() => { throw new Error("That file isn't a zip Folio can open"); });
    for (const f of Object.values(zip.files)) {
      if (f.dir || /(^|\/)(__MACOSX|\.DS_Store)/.test(f.name)) continue;
      const declared = (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
      if (total + declared > MAX_BYTES) throw new Error("The export is too large when unpacked (over 600 MB)");
      const b = await f.async("nodebuffer");
      total += b.length;
      if (total > MAX_BYTES) throw new Error("The export is too large when unpacked (over 600 MB)");
      if (out.size > MAX_FILES) throw new Error("The export has too many files in it");
      if (/\.zip$/i.test(f.name) && depth < 2) await walk(b, depth + 1);
      else out.set(f.name.replace(/\\/g, "/").normalize("NFC"), b);
    }
  };
  await walk(buf, 0);
  return out;
}

/** "React JS 0a1b…" → name and Notion id */
function splitName(base: string): { name: string; hash: string | null } {
  const m = /^(.*?)\s*([0-9a-f]{32})$/.exec(base);
  return m ? { name: m[1], hash: m[2] } : { name: base, hash: null };
}
const key = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

export type Role = "notes" | "notebooks" | "topics" | "skip";
export type NotionDb = { key: string; name: string; columns: string[]; rows: number; role: Role };
export type NotionPage = {
  path: string; hash: string | null; title: string; body: string; props: Record<string, string>; db: string | null;
  /** the page this one sits inside, if any */
  parent: string | null;
};
export type NotionExport = { files: Files; dbs: NotionDb[]; pages: Map<string, NotionPage>; csvRows: Map<string, Record<string, string>[]> };

function guessRole(name: string): Role {
  if (/notebook/i.test(name)) return "notebooks";
  if (/topic|tag/i.test(name)) return "topics";
  if (/note/i.test(name)) return "notes";
  return "skip";
}

/** The "Property: value" lines under a page's title, when they match the database's columns. */
export function splitPage(md: string, columns: string[]): { title: string; props: Record<string, string>; body: string } {
  const lines = md.replace(/^﻿/, "").replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  let title = "";
  const h1 = /^#\s+(.*)$/.exec(lines[i] ?? "");
  if (h1) { title = h1[1].trim(); i++; } else if (/^#\s*$/.test(lines[i] ?? "")) i++;
  const props: Record<string, string> = {};
  let j = i;
  while (j < lines.length && !lines[j].trim()) j++;
  const start = j;
  const cols = new Map(columns.map((c) => [key(c), c]));
  for (; j < lines.length; j++) {
    const m = /^([^:]{1,80}):\s?(.*)$/.exec(lines[j]);
    const col = m && cols.get(key(m[1]));
    if (!col) break;
    props[col] = m![2].trim();
  }
  if (j > start) i = j;
  return { title, props, body: lines.slice(i).join("\n").trim() };
}

export function readExport(files: Files): NotionExport {
  const dbs: NotionDb[] = [];
  const csvRows: NotionExport["csvRows"] = new Map();
  const dirDb = new Map<string, NotionDb>(); // folder holding a database's pages -> that database
  const names = [...files.keys()];
  for (const p of names) {
    if (!/\.csv$/i.test(p)) continue;
    const base = p.replace(/\.csv$/i, "");
    const isAll = /_all$/.test(base);
    const id = base.replace(/_all$/, "");
    if (!isAll && files.has(`${id}_all.csv`)) continue; // "_all" has every row, the other only the ones the view showed
    const [head, ...rows] = parseCsv(files.get(p)!.toString("utf8").replace(/^﻿/, ""));
    if (!head?.length) continue;
    const { name } = splitName(path.posix.basename(id));
    const db: NotionDb = { key: id, name: name || "Untitled", columns: head, rows: rows.length, role: guessRole(name) };
    dbs.push(db);
    csvRows.set(id, rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""]))));
    for (const dir of [id, path.posix.join(path.posix.dirname(id), name)]) if (!dirDb.has(dir)) dirDb.set(dir, db);
  }
  const pages: NotionExport["pages"] = new Map();
  const dirPage = new Map<string, string>(); // folder holding a page's sub-pages and pictures -> that page
  const mds = names.filter((p) => /\.md$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length);
  for (const p of mds) {
    const base = p.replace(/\.md$/i, "");
    const dir = path.posix.dirname(p);
    const { name, hash } = splitName(path.posix.basename(base));
    const db = dirDb.get(dir) ?? null;
    const s = splitPage(files.get(p)!.toString("utf8"), db?.columns ?? []);
    const title = s.title || name;
    if (db) {
      // anything the page itself doesn't list is in the table
      const titleCol = db.columns[0];
      const row = csvRows.get(db.key)!.find((r) => key(r[titleCol] ?? "") === key(title));
      if (row) s.props = { ...row, ...s.props };
    }
    pages.set(p, { path: p, hash, title, body: s.body, props: s.props, db: db?.key ?? null, parent: null });
    for (const d of [base, path.posix.join(dir, name)]) if (!dirPage.has(d)) dirPage.set(d, p);
  }
  for (const pg of pages.values()) {
    if (pg.db) continue;
    const owner = dirPage.get(path.posix.dirname(pg.path));
    if (owner && owner !== pg.path) pg.parent = owner;
  }
  return { files, dbs, pages, csvRows };
}

// ---------- the plan ----------

export type PlanNote = {
  path: string | null; hash: string | null; title: string; body: string; status: NoteStatus; notebook: string | null; topics: string[];
  archived: boolean; saved: boolean; created: number | null; updated: number | null; children: PlanChild[]; toInbox: boolean;
};
export type PlanChild = { path: string | null; title: string; body: string; children: PlanChild[] };
export type Plan = { notes: PlanNote[]; notebooks: string[]; topics: string[]; merged: string[]; skipped: string[]; warnings: string[] };

/** Notion ids in some text. The space before one is often written %20, which would otherwise read as part of it. */
const hashes = (s: string) => s.replace(/%20/g, " ").match(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/g) ?? [];
const truthy = (s: string) => /^(yes|true|checked|1|☑|✅)$/i.test(s.trim());

/** Names in a relation cell: "React JS (https://…), Liquid (Notebooks/Liquid%20….md)" */
function relationNames(v: string): string[] {
  const bare = v.replace(/\s*\((?:[^()]|\([^()]*\))*\)/g, "").trim();
  return bare ? [bare, ...bare.split(/\s*,\s*/)].filter(Boolean) : [];
}

export function parseNotionDate(v: string): number | null {
  const s = v.split(/\s*(?:→|->)\s*/)[0].replace(/\s*\((?:[A-Z]{2,5}|GMT[^)]*|UTC[^)]*)\)\s*$/, "").replace(/^@/, "").trim();
  if (!s) return null;
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(.*)$/.exec(s);
  const t = Date.parse(dmy ? `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}${dmy[4] ? ` ${dmy[4].trim()}` : "T00:00:00"}` : s);
  return Number.isFinite(t) && t > Date.UTC(1995, 0, 1) && t < Date.now() + 86400_000 * 366 ? t : null;
}

export function statusOf(v: string): NoteStatus | "archived" | null {
  if (/archiv/i.test(v)) return "archived";
  if (/final|done|complete|publish|finish/i.test(v)) return "finalized";
  if (/draft|progress|writing|doing|review/i.test(v)) return "drafting";
  if (/inbox|not started|to ?do|new|idea|captur/i.test(v)) return "inbox";
  return null;
}

/** Notion's notebook and topic templates hold a box with just a heading and a linked table in it. */
const dropStubs = (body: string) =>
  body.replace(/<aside>([\s\S]*?)<\/aside>/g, (all, t: string) =>
    t.replace(/^\s*#+ .*$/gm, "").replace(/\[[^\]]*\]\((?:[^()]|\([^()]*\))*\.csv\)/g, "").replace(/[#>*\-\s]/g, "") ? all : "");

/** Text left once links to tables are gone: is there something worth keeping? */
const ownText = (body: string) => dropStubs(body).replace(/\[[^\]]*\]\([^)]*\.csv\)/g, "").replace(/[#>*\-\s]/g, "");

export function makePlan(ex: NotionExport, roles: Record<string, Role> = {}): Plan {
  const role = (k: string | null) => (k ? roles[k] ?? ex.dbs.find((d) => d.key === k)?.role ?? "skip" : "skip");
  const plan: Plan = { notes: [], notebooks: [], topics: [], merged: [], skipped: [], warnings: [] };
  const pages = [...ex.pages.values()];

  // notebooks and topics: same name (ignoring capitals) = the same one
  const collect = (r: "notebooks" | "topics") => {
    const byKey = new Map<string, string>();
    const byHash = new Map<string, string>();
    const seenRow = new Set<string>();
    for (const p of pages) {
      if (role(p.db) !== r) continue;
      const k = key(p.title);
      if (!k) continue;
      if (!byKey.has(k)) byKey.set(k, p.title.trim());
      else if (!seenRow.has(p.hash ?? p.path) && !plan.merged.includes(byKey.get(k)!)) plan.merged.push(byKey.get(k)!);
      seenRow.add(p.hash ?? p.path);
      if (p.hash) byHash.set(p.hash, byKey.get(k)!);
    }
    for (const d of ex.dbs) if (role(d.key) === r) for (const row of ex.csvRows.get(d.key)!) { const t = (row[d.columns[0]] ?? "").trim(); if (t && !byKey.has(key(t))) byKey.set(key(t), t); }
    return { byKey, byHash };
  };
  const books = collect("notebooks"), topics = collect("topics");
  plan.notebooks = [...books.byKey.values()];
  plan.topics = [...topics.byKey.values()];

  const find = (g: typeof books, v: string): string[] => {
    const ids = hashes(v).map((h) => g.byHash.get(h)).filter((x): x is string => !!x);
    if (ids.length) return [...new Set(ids)];
    const out = relationNames(v).map((n) => g.byKey.get(key(n))).filter((x): x is string => !!x);
    return [...new Set(out)];
  };

  // notes: every page in a notes table (the same page can appear in more than one)
  const noteHashes = new Map<string, PlanNote>();
  const noteTitles = new Map<string, PlanNote[]>();
  const add = (n: PlanNote) => { plan.notes.push(n); if (n.hash) noteHashes.set(n.hash, n); (noteTitles.get(key(n.title)) ?? noteTitles.set(key(n.title), []).get(key(n.title))!).push(n); };
  const used = new Set<string>();

  const childrenOf = (p: string, depth = 0): PlanChild[] => {
    if (depth > 20) return [];
    const out: PlanChild[] = [];
    for (const c of pages) if (c.parent === p && !used.has(c.path)) { used.add(c.path); out.push({ path: c.path, title: c.title || "Untitled", body: c.body, children: childrenOf(c.path, depth + 1) }); }
    // a table inside a note becomes a sub-page holding the table, with its rows below it
    const base = p.replace(/\.md$/i, "");
    const dirs = [base, path.posix.join(path.posix.dirname(base), splitName(path.posix.basename(base)).name)];
    for (const d of ex.dbs) {
      if (role(d.key) !== "skip" || !dirs.includes(path.posix.dirname(d.key)) || used.has(d.key)) continue;
      used.add(d.key);
      const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
      const rows = ex.csvRows.get(d.key)!;
      if (!rows.length) continue; // an empty table, or a linked view of one that's imported anyway
      const table = [`| ${d.columns.map(cell).join(" | ")} |`, `|${d.columns.map(() => " --- ").join("|")}|`, ...rows.map((r) => `| ${d.columns.map((c) => cell(r[c] ?? "")).join(" | ")} |`)].join("\n");
      const kids: PlanChild[] = [];
      for (const c of pages) if (c.db === d.key && !used.has(c.path)) { used.add(c.path); kids.push({ path: c.path, title: c.title || "Untitled", body: c.body, children: childrenOf(c.path, depth + 1) }); }
      out.push({ path: `${d.key}.csv`, title: d.name, body: table, children: kids });
      plan.warnings.push(`The table “${d.name}” becomes a sub-page with a plain table.`);
    }
    return out;
  };

  const build = (o: { page: NotionPage | null; title: string; props: Record<string, string> }): PlanNote => {
    let status: NoteStatus = "inbox", archived = false, saved = false, created: number | null = null, updated: number | null = null;
    const bookHits: string[] = [], topicHits: string[] = [];
    const entries = Object.entries(o.props);
    const statusCol = entries.find(([k]) => /status|stage|state/i.test(k));
    const st = statusCol ? statusOf(statusCol[1]) : null;
    if (st === "archived") archived = true; else if (st) status = st;
    for (const [k, v] of entries) {
      if (!v.trim()) continue;
      if (/archiv/i.test(k) && truthy(v)) archived = true;
      else if (/saved|bookmark|favou?rite|starred/i.test(k) && truthy(v)) saved = true;
      else if (/created/i.test(k)) created = parseNotionDate(v) ?? created;
      else if (/edited|updated|modified/i.test(k)) updated = parseNotionDate(v) ?? updated;
      else if (/date/i.test(k) && !created) created = parseNotionDate(v);
      // relations: by the linked page's id first, else by name in a column that sounds right
      if (hashes(v).length || /notebook/i.test(k)) bookHits.push(...find(books, v));
      if (hashes(v).length || /topic|tag/i.test(k)) {
        topicHits.push(...find(topics, v));
        if (/topic|tag/i.test(k) && !hashes(v).length && !ex.dbs.some((d) => role(d.key) === "topics" || guessRole(d.name) === "topics")) {
          // topics kept as a plain multi-select instead of a table
          for (const n of v.split(/\s*,\s*/).filter(Boolean)) { if (!topics.byKey.has(key(n))) { topics.byKey.set(key(n), n); plan.topics.push(n); } topicHits.push(topics.byKey.get(key(n))!); }
        }
      }
    }
    return {
      path: o.page?.path ?? null, hash: o.page?.hash ?? null, title: o.title, body: o.page?.body ?? "", status, notebook: bookHits[0] ?? null, topics: [...new Set(topicHits)],
      archived, saved, created, updated, children: [], toInbox: false,
    };
  };

  for (const p of pages) {
    if (role(p.db) !== "notes") continue;
    used.add(p.path);
    if (p.hash && noteHashes.has(p.hash)) continue;
    add(build({ page: p, title: p.title || "Untitled", props: p.props }));
  }
  for (const n of plan.notes) if (n.path) n.children = childrenOf(n.path);
  for (const d of ex.dbs) {
    if (role(d.key) !== "notes") continue;
    for (const row of ex.csvRows.get(d.key)!) {
      const t = (row[d.columns[0]] ?? "").trim();
      if (t && !noteTitles.has(key(t))) add(build({ page: null, title: t, props: row }));
    }
  }

  // the link may only be written on the notebook's or topic's side
  for (const p of pages) {
    const r = role(p.db);
    if (r !== "notebooks" && r !== "topics") continue;
    const name = (r === "notebooks" ? books : topics).byKey.get(key(p.title));
    for (const [k, v] of Object.entries(p.props)) {
      const hit = hashes(v).map((h) => noteHashes.get(h)).filter((x): x is PlanNote => !!x);
      const found = hit.length ? hit : /note/i.test(k) && !hashes(v).length ? relationNames(v).flatMap((n) => noteTitles.get(key(n)) ?? []) : [];
      for (const n of found) {
        if (r === "notebooks") n.notebook ??= name ?? null;
        else if (name && !n.topics.includes(name)) n.topics.push(name);
      }
    }
    // something written on the notebook's own page is kept as a note inside it
    used.add(p.path);
    const kids = childrenOf(p.path);
    if (ownText(p.body).length > 20 || kids.length) {
      const n: PlanNote = { path: p.path, hash: p.hash, title: p.title, body: p.body, status: "inbox", notebook: r === "notebooks" ? name ?? null : null, topics: r === "topics" && name ? [name] : [], archived: false, saved: false, created: null, updated: null, children: kids, toInbox: false };
      plan.notes.push(n);
      plan.warnings.push(`The ${r === "notebooks" ? "notebook" : "topic"} page “${p.title}” has its own writing, so that becomes a note inside it.`);
    }
  }
  for (const n of plan.notes) if (!n.notebook) { n.toInbox = n.status !== "inbox"; n.status = "inbox"; }
  const multi = plan.notes.filter((n) => n.path && Object.entries(ex.pages.get(n.path)!.props).some(([, v]) => find(books, v).length > 1 && hashes(v).length > 1)).length;
  if (multi) plan.warnings.push(`${multi} ${multi === 1 ? "note is" : "notes are"} in more than one notebook in Notion; Folio keeps the first.`);

  for (const p of pages) if (!used.has(p.path)) plan.skipped.push(p.title || p.path);
  if (!plan.notes.length) plan.warnings.push("No notes found. Check that the right table is marked as Notes.");
  return plan;
}

// ---------- links and pictures inside a page ----------

/** Every [text](target) and ![alt](target) whose target is in the export, or is a Notion page, gets a new address. `to` returns null to leave it as it is, or "" to keep just the words. */
export function rewriteLinks(body: string, to: (target: string, image: boolean) => string | null): string {
  return body.replace(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(<?((?:[^()\s<>]|\([^()]*\))+)>?\)/g, (all, bang: string, text: string, target: string) => {
    const next = to(target, bang === "!");
    return next === null ? all : next === "" ? text : `${bang}[${text}](${next})`;
  });
}

/** The file in the export a relative link points at. */
export function resolveIn(files: { has(p: string): boolean }, from: string, target: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  const clean = target.split("#")[0];
  for (const t of [safeDecode(clean), clean]) {
    const full = path.posix.normalize(path.posix.join(path.posix.dirname(from), t)).normalize("NFC");
    if (files.has(full)) return full;
  }
  return null;
}
function safeDecode(s: string) { try { return decodeURIComponent(s); } catch { return s; } }

/** Notion's callouts come out as HTML; turn them into quotes. */
export const tidyMarkdown = (md: string) =>
  dropStubs(md).replace(/<aside>\s*([\s\S]*?)\s*<\/aside>/g, (_, t: string) => t.trim().split("\n").map((l) => `> ${l}`).join("\n"));
