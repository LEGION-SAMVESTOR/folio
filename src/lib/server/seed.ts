import "server-only";
import type { FolioPartialBlock } from "@/components/editor/schema";
import { now, run, uid } from "../db";
import { bn } from "./bn";

export function blocksToState(blocks: FolioPartialBlock[]): Uint8Array {
  return bn().blocksToState(blocks as any[]);
}

export function createPageWithBlocks(o: { title: string; icon?: string; parentId?: string | null; userId: string; blocks: FolioPartialBlock[]; position?: number; visibility?: "workspace" | "private" }) {
  const id = uid();
  const t = now();
  run(
    `INSERT INTO pages (id, parent_id, kind, title, icon, visibility, owner_id, position, created_by, created_at, updated_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, o.parentId ?? null, "page", o.title, o.icon ?? null, o.visibility ?? "workspace", o.userId, o.position ?? t, o.userId, t, o.userId, t,
  );
  const state = blocksToState(o.blocks);
  run("INSERT INTO docs (name, state, text, updated_at) VALUES (?,?,?,?)", `page:${id}`, state, "", t);
  return id;
}

const p = (text: string): FolioPartialBlock => ({ type: "paragraph", content: text });
const h = (level: 1 | 2 | 3, text: string): FolioPartialBlock => ({ type: "heading", props: { level }, content: text });
const b = (text: string): FolioPartialBlock => ({ type: "bulletListItem", content: text });

export function seedWorkspace(userId: string) {
  const t = now();
  createPageWithBlocks({
    title: "Welcome to Folio", icon: "👋", userId, position: 1,
    blocks: [
      { type: "callout", props: { emoji: "💡", tone: "blue" }, content: "Folio is our office workspace — pages, wikis, databases, and the client work log, all on our own network." } as any,
      h(2, "The daily workflow"),
      { type: "numberedListItem", content: "Open Clients and pick (or add) a client." },
      { type: "numberedListItem", content: "Create a task under it and assign the people working on it." },
      { type: "numberedListItem", content: "Inside the task, use “Add entry” to log what you did. Every entry is stamped with the date, time and your name." },
      { type: "numberedListItem", content: "Use My Day / Team Day to see what happened on any date." },
      h(2, "Who can edit what"),
      b("You start on My Tasks: tasks you created or are assigned to."),
      b("You can open anyone's task to read it. Only its creator and assignees can edit it or add entries."),
      b("Anyone can comment on a task to ask a question."),
      h(2, "Editor tips"),
      b("Type / for blocks (headings, to-dos, toggles, callouts, tables, code, images, files…)."),
      b("Type @ to mention a person or link a page or task."),
      b("Markdown works: # heading, - bullet, [] to-do, > toggle, ``` code."),
      b("Ctrl+K searches everything."),
      p(""),
    ],
  });
  createPageWithBlocks({
    title: "Team wiki", icon: "📚", userId, position: 2,
    blocks: [p("Processes, SOPs and how-tos live here. Add sub-pages from the sidebar (hover the page → +).")],
  });
  run("INSERT INTO clients (id, name, color, contact, notes, status, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    uid(), "Internal", "#6940a5", "", "Our own work — tooling, admin, R&D.", "active", userId, t, t);
}
