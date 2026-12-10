import { Server } from "@hocuspocus/server";
import * as Y from "yjs";
import { userFromCookieHeader } from "../auth-core";
import { docAccess } from "../access";
import { get, now, run } from "../db";
import { indexDoc } from "../search";
import { logActivity } from "../activity";
import type { User } from "../types";

import { FRAGMENT } from "./constants";
export { FRAGMENT };
const SNAPSHOT_EVERY = 10 * 60_000;
const EDIT_LOG_EVERY = 30 * 60_000;
const lastEditLog = new Map<string, number>();

type Ctx = { user?: User };

export function fragmentText(doc: Y.Doc): string {
  const frag = doc.getXmlFragment(FRAGMENT);
  const out: string[] = [];
  const walk = (n: Y.XmlElement | Y.XmlText | Y.XmlFragment) => {
    if (n instanceof Y.XmlText) { out.push(n.toString().replace(/<[^>]+>/g, "")); return; }
    const el = n as Y.XmlElement;
    for (const c of el.toArray()) walk(c as any);
    if (n instanceof Y.XmlElement && ["paragraph", "heading", "bulletListItem", "numberedListItem", "checkListItem", "codeBlock", "blockContainer"].includes(n.nodeName)) out.push("\n");
  };
  walk(frag);
  return out.join("").replace(/\n{3,}/g, "\n\n").trim();
}

export function createCollabServer() {
  return new Server<Ctx>({
    name: "folio",
    quiet: true,
    debounce: 1500,
    maxDebounce: 8000,
    stopOnSignals: false,
    async onConnect({ requestHeaders, documentName, connectionConfig, context }) {
      const user = userFromCookieHeader(requestHeaders.get("cookie"));
      if (!user) throw new Error("not signed in");
      const access = docAccess(documentName, user);
      if (access === "none") throw new Error("forbidden");
      connectionConfig.readOnly = access === "read";
      connectionConfig.isAuthenticated = true;
      context.user = user;
    },
    async onLoadDocument({ document, documentName }) {
      const row = get<{ state: Uint8Array }>("SELECT state FROM docs WHERE name = ?", documentName);
      if (row?.state) Y.applyUpdate(document, new Uint8Array(row.state));
      return document;
    },
    async onStoreDocument({ document, documentName, lastContext }) {
      const state = Y.encodeStateAsUpdate(document);
      const text = fragmentText(document);
      const t = now();
      // only a real change of the text counts as an edit (opening a task also stores its empty body)
      const before = get<{ text: string }>("SELECT text FROM docs WHERE name = ?", documentName)?.text ?? "";
      const changed = before.trim() !== text.trim();
      run(
        "INSERT INTO docs (name, state, text, updated_at) VALUES (?,?,?,?) ON CONFLICT(name) DO UPDATE SET state = excluded.state, text = excluded.text, updated_at = excluded.updated_at",
        documentName, state, text, t,
      );
      const userId = lastContext?.user?.id ?? null;
      const last = get<{ created_at: number }>("SELECT created_at FROM doc_snapshots WHERE doc_name = ? ORDER BY created_at DESC LIMIT 1", documentName);
      if (!last || t - last.created_at > SNAPSHOT_EVERY) {
        run("INSERT INTO doc_snapshots (doc_name, state, text, created_at, created_by) VALUES (?,?,?,?,?)", documentName, state, text, t, userId);
      }
      const [kind, id] = documentName.split(":");
      if (kind === "page") {
        const page = get<{ title: string; kind: string }>("SELECT title, kind FROM pages WHERE id = ?", id);
        if (page) {
          run("UPDATE pages SET updated_at = ?, updated_by = COALESCE(?, updated_by) WHERE id = ?", t, userId, id);
          indexDoc(page.kind === "row" ? "row" : "page", id, page.title, text);
        }
      } else if (kind === "task") {
        const task = get<{ title: string; client_id: string }>("SELECT title, client_id FROM tasks WHERE id = ?", id);
        if (task) {
          if (changed) run("UPDATE tasks SET updated_at = ? WHERE id = ?", t, id);
          const entries = get<{ txt: string }>("SELECT group_concat(text, ' ') AS txt FROM entries WHERE task_id = ? AND deleted_at IS NULL", id)?.txt ?? "";
          indexDoc("task", id, task.title, text + "\n" + entries);
        }
      }
      if (userId && changed) {
        const key = `${userId}:${documentName}`;
        if (t - (lastEditLog.get(key) ?? 0) > EDIT_LOG_EVERY) {
          lastEditLog.set(key, t);
          if (kind === "page") {
            const p = get<{ title: string }>("SELECT title FROM pages WHERE id = ?", id);
            logActivity(userId, "page.edited", { pageId: id, summary: p?.title || "Untitled" });
          } else if (kind === "task") {
            const tk = get<{ title: string; client_id: string }>("SELECT title, client_id FROM tasks WHERE id = ?", id);
            logActivity(userId, "task.body_edited", { taskId: id, clientId: tk?.client_id, summary: tk?.title ?? "" });
          }
        }
      }
    },
  });
}
