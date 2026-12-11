// Saves a Notion export into the knowledge base. Nothing is saved on a dry run.
import fs from "node:fs";
import path from "node:path";
import { all, get, now, run, tx, uid } from "../db";
import { UPLOAD_DIR } from "../config";
import { makeBackup } from "../backup";
import { inGroup, record } from "../changes";
import { logActivity } from "../activity";
import { indexDoc } from "../search";
import { PALETTE } from "../types";
import { makePlan, readExport, resolveIn, rewriteLinks, tidyMarkdown, unzip, type NotionDb, type PlanChild, type PlanNote, type Role } from "../notionzip";
import { notionToBlocks } from "../notionblocks";
import { bn } from "./bn";

export type ImportSummary = {
  dbs: NotionDb[];
  notes: { title: string; notebook: string | null; topics: string[]; status: string; pictures: number; subpages: number; created: number | null; archived: boolean; toInbox: boolean; already: false | "here" | "trash" }[];
  notebooks: { name: string; notes: number; exists: boolean }[];
  topics: { name: string; notes: number; exists: boolean }[];
  merged: string[]; skipped: string[]; warnings: string[]; files: number; missing: number;
  saved: boolean;
};

const MIME: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".bmp": "image/bmp",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".pdf": "application/pdf",
};
const isImage = (p: string) => (MIME[path.extname(p).toLowerCase()] ?? "").startsWith("image/");
const sourceOf = (n: PlanNote) => `notion:${n.hash ?? `title:${n.title.trim().toLowerCase()}`}`;
const NOTION_PAGE = /^https?:\/\/(?:www\.|app\.)?notion\.(?:so|com|site)\/.*?([0-9a-f]{32})/;

export async function importNotion(buf: ArrayBuffer, userId: string, dry: boolean, roles: Record<string, Role> = {}): Promise<ImportSummary> {
  const ex = readExport(await unzip(buf));
  if (!ex.pages.size) throw new Error("There are no pages in this zip. In Notion choose Export → Markdown & CSV, with subpages included.");
  const plan = makePlan(ex, roles);

  const have = new Map(all<{ page_id: string; source: string }>("SELECT page_id, source FROM kb_notes WHERE source IS NOT NULL").map((r) => [r.source, r.page_id]));
  const inTrash = new Set(all<{ source: string }>("SELECT n.source FROM kb_notes n JOIN pages p ON p.id = n.page_id WHERE p.trashed_at IS NOT NULL AND n.source IS NOT NULL").map((r) => r.source));
  const groupIds = { notebook: new Map<string, string>(), topic: new Map<string, string>() };
  for (const g of all<{ id: string; kind: "notebook" | "topic"; name: string }>("SELECT id, kind, name FROM kb_groups WHERE trashed_at IS NULL")) groupIds[g.kind].set(g.name.trim().toLowerCase(), g.id);
  const fresh = plan.notes.filter((n) => !have.has(sourceOf(n)));

  // where every imported page will live, so links between them keep working
  const pageIds = new Map<string, string>(); // path in the zip -> page id
  const byHash = new Map<string, string>();
  const ids = new Map<PlanNote | PlanChild, string>();
  const give = (c: PlanNote | PlanChild, id: string, hash: string | null | undefined) => {
    ids.set(c, id);
    if (c.path) pageIds.set(c.path, id);
    if (hash) byHash.set(hash, id);
    for (const k of c.children) give(k, uid(), k.path ? ex.pages.get(k.path)?.hash : null);
  };
  for (const n of plan.notes) {
    const old = have.get(sourceOf(n));
    if (old) { if (n.path) pageIds.set(n.path, old); if (n.hash) byHash.set(n.hash, old); }
    else give(n, uid(), n.hash);
  }

  // pictures and files used by the pages being imported
  const uploads = new Map<string, { id: string; file: string }>();
  let missing = 0;
  const convert = (c: PlanNote | PlanChild, notes: { pictures: number }) => {
    const from = c.path ?? "";
    return rewriteLinks(tidyMarkdown(c.body), (target, image) => {
      const web = NOTION_PAGE.exec(target);
      if (web) return byHash.has(web[1]) ? `/p/${byHash.get(web[1])}` : null;
      const file = resolveIn(ex.files, from, target);
      if (file && (/\.md$/i.test(file) || /\.csv$/i.test(file))) return pageIds.has(file) ? `/p/${pageIds.get(file)}` : "";
      if (file) {
        if (!uploads.has(file)) { const id = uid(); uploads.set(file, { id, file: id + path.extname(file).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10) }); }
        if (isImage(file)) notes.pictures++;
        return `/api/files/${uploads.get(file)!.file}`;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || /^[#/]/.test(target)) return null;
      missing++;
      return image ? "" : null;
    });
  };
  const bodies = new Map<PlanNote | PlanChild, string>();
  const countKids = (c: PlanNote | PlanChild): number => c.children.reduce((n, k) => n + 1 + countKids(k), 0);
  const notesOut = plan.notes.map((n) => {
    const seen = { pictures: 0 };
    const already = !have.has(sourceOf(n)) ? false as const : inTrash.has(sourceOf(n)) ? "trash" as const : "here" as const;
    if (!already) { const go = (c: PlanNote | PlanChild) => { bodies.set(c, convert(c, seen)); c.children.forEach(go); }; go(n); }
    return { title: n.title, notebook: n.notebook, topics: n.topics, status: n.status, pictures: seen.pictures, subpages: countKids(n), created: n.created, archived: n.archived, toInbox: n.toInbox, already };
  });
  if (missing) plan.warnings.push(`${missing} ${missing === 1 ? "link or picture points" : "links or pictures point"} at something that isn't in the zip.`);
  const summary: ImportSummary = {
    dbs: ex.dbs.map((d) => ({ ...d, role: roles[d.key] ?? d.role })), notes: notesOut,
    notebooks: plan.notebooks.map((name) => ({ name, notes: plan.notes.filter((n) => n.notebook === name).length, exists: groupIds.notebook.has(name.trim().toLowerCase()) })),
    topics: plan.topics.map((name) => ({ name, notes: plan.notes.filter((n) => n.topics.includes(name)).length, exists: groupIds.topic.has(name.trim().toLowerCase()) })),
    merged: plan.merged, skipped: plan.skipped, warnings: plan.warnings, files: uploads.size, missing, saved: false,
  };
  if (dry) return summary;

  // turn the text into Folio pages first: if anything in the export can't be read, nothing has been saved yet
  const docs = new Map<PlanNote | PlanChild, { state: Uint8Array; text: string; image: string | null }>();
  for (const [c, md] of bodies) {
    const blocks = await notionToBlocks(md, (s) => bn().markdownToBlocks(s));
    const state = bn().blocksToState(blocks);
    docs.set(c, { state, ...bn().stateInfo(state) });
  }
  makeBackup("manual");
  const t = now();
  const written: string[] = [];
  try {
    for (const [src, u] of uploads) {
      const file = path.join(UPLOAD_DIR, u.file);
      fs.writeFileSync(file, ex.files.get(src)!);
      written.push(file);
    }
    inGroup(() => tx(() => {
      for (const [src, u] of uploads) {
        run("INSERT INTO uploads (id, file_name, original_name, mime, size, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)",
          u.id, u.file, path.posix.basename(src).slice(0, 255), MIME[path.extname(src).toLowerCase()] ?? "application/octet-stream", ex.files.get(src)!.length, userId, t);
      }
      const makeGroups = (kind: "notebook" | "topic", names: string[]) => {
        for (const name of names) {
          const k = name.trim().toLowerCase();
          if (groupIds[kind].has(k)) continue;
          const id = uid();
          groupIds[kind].set(k, id);
          run("INSERT INTO kb_groups (id, kind, name, color, source, created_by, created_at) VALUES (?,?,?,?,'notion',?,?)", id, kind, name.trim().slice(0, 80), PALETTE[groupIds[kind].size % PALETTE.length], userId, t);
          record(userId, "kbgroup", id, "created", false, true);
        }
      };
      makeGroups("notebook", plan.notebooks);
      makeGroups("topic", plan.topics);

      const savePage = (c: PlanNote | PlanChild, kind: "note" | "page", parent: string | null, position: number, created: number, updated: number) => {
        const id = ids.get(c)!;
        const d = docs.get(c)!;
        run("INSERT INTO pages (id, parent_id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,'workspace',?,?,?,?,?,?)",
          id, parent, kind, c.title.slice(0, 300), userId, position, userId, created, userId, updated);
        run("INSERT INTO docs (name, state, text, updated_at) VALUES (?,?,?,?)", `page:${id}`, d.state, d.text, t);
        run("INSERT INTO doc_snapshots (doc_name, state, text, created_at, created_by) VALUES (?,?,?,?,?)", `page:${id}`, d.state, d.text, t, userId);
        indexDoc("page", id, c.title, d.text);
        c.children.forEach((k, i) => savePage(k, "page", id, i + 1, created, updated));
      };
      for (const n of fresh) {
        const created = n.created ?? n.updated ?? t;
        savePage(n, "note", null, 0, created, n.updated ?? created);
        const id = ids.get(n)!;
        run("INSERT INTO kb_notes (page_id, notebook_id, status, archived_at, image, source) VALUES (?,?,?,?,?,?)",
          id, n.notebook ? groupIds.notebook.get(n.notebook.trim().toLowerCase()) ?? null : null, n.status, n.archived ? t : null, docs.get(n)!.image, sourceOf(n));
        for (const x of n.topics) run("INSERT OR IGNORE INTO kb_note_topics (page_id, topic_id) VALUES (?,?)", id, groupIds.topic.get(x.trim().toLowerCase())!);
        if (n.saved) run("INSERT OR IGNORE INTO favorites (user_id, target_type, target_id, position) VALUES (?,'note',?,?)", userId, id, t);
        record(userId, "page", id, "created", false, true);
      }
      if (fresh.length) logActivity(userId, "kb.imported", { summary: `${fresh.length} notes from Notion`, meta: { notes: fresh.length } });
    }));
  } catch (e) {
    for (const f of written) fs.rmSync(f, { force: true });
    throw e;
  }
  return { ...summary, saved: true };
}

export const importedBefore = () => !!get("SELECT 1 FROM kb_notes WHERE source IS NOT NULL LIMIT 1");
