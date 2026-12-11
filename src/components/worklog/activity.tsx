"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Briefcase, Check, FileText, MessageSquare, NotebookPen, Pencil, Plus, Trash2, UserPlus, Zap } from "lucide-react";
import { TASK_STATUSES, type User } from "@/lib/types";
import { statusDef } from "@/lib/workcfg";
import type { ActivityRow } from "@/lib/server/queries";

const statusLabel = (s: unknown) => statusDef(TASK_STATUSES, String(s)).label;

export function activityIcon(action: string): ReactNode {
  const I = action.startsWith("entry.") ? NotebookPen : action === "task.created" ? Plus : action === "task.completed" ? Check
    : action === "task.status" ? ArrowRight : action === "task.assigned" ? UserPlus : action === "task.deleted" || action === "page.trashed" ? Trash2
    : action.startsWith("task.") ? Pencil : action.startsWith("comment.") ? MessageSquare : action.startsWith("client.") ? Briefcase
    : action.startsWith("page.") || action.startsWith("database.") ? FileText : Zap;
  return <I size={14} />;
}

/** Human sentence for an activity row. `withTarget` adds the task/page name as a link. */
export function describeActivity(a: Pick<ActivityRow, "action" | "summary" | "meta" | "task_id" | "task_title" | "page_id" | "page_title" | "client_id" | "client_name">, userMap: Map<string, User>, withTarget = true): ReactNode {
  const meta = safe(a.meta);
  const task = withTarget && a.task_id ? <Link href={`/tasks/${a.task_id}`} className="font-medium hover:underline">{a.task_title ?? a.summary}</Link> : null;
  const page = withTarget && a.page_id ? <Link href={`/p/${a.page_id}`} className="font-medium hover:underline">{a.page_title || a.summary || "Untitled"}</Link> : null;
  const on = (x: ReactNode) => (x ? <> on {x}</> : null);
  switch (a.action) {
    case "entry.created": return <>added an entry{on(task)}{meta.minutes ? <span className="text-muted"> · {fmtMin(meta.minutes)}</span> : null}</>;
    case "entry.edited": return <>edited an entry{on(task)}</>;
    case "entry.deleted": return <>removed an entry{on(task)}</>;
    case "entry.restored": return <>restored an entry{on(task)}</>;
    case "task.created": return <>created task {task ?? <b>{a.summary}</b>}{meta.recurring ? " (recurring)" : meta.daily ? " (daily)" : ""}</>;
    case "task.completed": return <>completed {task ?? <b>{a.summary}</b>}</>;
    case "task.status": return <>moved {task ?? "the task"} from {statusLabel(meta.from)} to <b>{statusLabel(meta.to)}</b>{meta.auto ? " (first entry)" : meta.undo ? " (undone)" : ""}{by(meta)}</>;
    case "task.assigned": {
      const names = (ids: string[] = []) => ids.map((i) => userMap.get(i)?.name ?? "someone").join(", ");
      return <>{meta.added?.length ? <>assigned {names(meta.added)}</> : null}{meta.added?.length && meta.removed?.length ? " and " : ""}{meta.removed?.length ? <>unassigned {names(meta.removed)}</> : null}{on(task)}{by(meta)}</>;
    }
    case "task.updated": {
      const keys = Object.keys(meta.changes ?? {}).map((k) => ({ title: "title", priority: "priority", due_date: "due date", tags: "tags", recurrence: "repeat", client_id: "client", team: "team", pending: "pending note", images: "image count", start_date: "start date" }[k] ?? k));
      return <>changed {keys.join(", ")}{on(task)}{by(meta)}</>;
    }
    case "kb.imported": return <>imported {a.summary} into the Knowledge Base</>;
    case "task.reverted": return <>put the {String(meta.field).toLowerCase()} back{on(task)}</>;
    case "page.reverted": return <>put the {String(meta.field).toLowerCase()} of {page ?? <b>{a.summary}</b>} back</>;
    case "task.restored": return <>restored {task ?? <b>{a.summary}</b>} from Trash</>;
    case "task.body_edited": return <>edited the description{on(task)}</>;
    case "task.deleted": return <>deleted task <b>{a.summary}</b></>;
    case "comment.added": return <>commented{task ? on(task) : page ? on(page) : meta.on ? <> on <b>{meta.on}</b></> : null}{a.summary ? <span className="text-muted">: “{a.summary.slice(0, 120)}”</span> : null}</>;
    case "client.created": return <>added client <ClientLink a={a} /></>;
    case "client.updated": return <>updated client <ClientLink a={a} />{meta.status ? ` (now ${meta.status})` : ""}</>;
    case "page.created": return <>created {page ?? <b>{a.summary}</b>}</>;
    case "database.created": return <>created database {page ?? <b>{a.summary}</b>}</>;
    case "page.edited": return <>edited {page ?? <b>{a.summary}</b>}</>;
    case "page.trashed": return <>moved <b>{a.summary || "Untitled"}</b> to trash</>;
    case "page.restored": return <>restored {page ?? <b>{a.summary}</b>}</>;
    case "page.version_restored": return <>restored an older version of {page ?? <b>{a.summary}</b>}</>;
    case "user.added": return <>added <b>{a.summary}</b> to Folio</>;
    case "backup.created": return <>made a backup</>;
    case "checkin.archived": return <>archived the <b>{meta.team}</b> check-in for {meta.day} (v{meta.version})</>;
    case "conversion.logged": return <>logged conversion <b>{a.summary}</b>{meta.new != null ? <> · {meta.new}%</> : null}</>;
    default: return <>{a.action} {a.summary}</>;
  }
}

/** Said after anything an automation rule did. */
const by = (meta: any) => (meta.rule ? <span className="text-muted"> · by the rule “{meta.rule}”</span> : null);

function ClientLink({ a }: { a: { client_id: string | null; client_name: string | null; summary: string } }) {
  return a.client_id ? <Link href={`/clients/${a.client_id}`} className="font-medium hover:underline">{a.client_name ?? a.summary}</Link> : <b>{a.summary}</b>;
}

function safe(s: string): any {
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}
function fmtMin(m: number) {
  const h = Math.floor(m / 60), r = m % 60;
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
}
