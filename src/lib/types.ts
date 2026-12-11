import { DEFAULT_STATUSES } from "./workcfg";
export type User = { id: string; name: string; color: string; avatar: string | null; is_admin: number; active: number; created_at: number; team?: string | null };

export type TaskStatus = string;
export type Priority = "low" | "medium" | "high" | "urgent";
export type EntryType = "update" | "note" | "blocker" | "feedback";

/** Default statuses; the live list (with admin overrides) comes from useSession().statuses / loadStatuses(). */
export const TASK_STATUSES = DEFAULT_STATUSES;
export const PRIORITIES: { id: Priority; label: string; color: string }[] = [
  { id: "urgent", label: "Urgent", color: "#e03e3e" },
  { id: "high", label: "High", color: "#d9730d" },
  { id: "medium", label: "Medium", color: "#2f80ed" },
  { id: "low", label: "Low", color: "#9b9a97" },
];
export const ENTRY_TYPES: { id: EntryType; label: string; color: string }[] = [
  { id: "update", label: "Update", color: "#2f80ed" },
  { id: "note", label: "Note", color: "#9b9a97" },
  { id: "blocker", label: "Blocker", color: "#e03e3e" },
  { id: "feedback", label: "Client feedback", color: "#9065b0" },
];
export const CLIENT_STATUSES = [
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "past", label: "Past" },
];

export const PALETTE = ["#e03e3e", "#d9730d", "#dfab01", "#0f7b6c", "#0b6e99", "#6940a5", "#ad1a72", "#64473a", "#2f80ed", "#0f9d58", "#c2410c", "#7c3aed"];

export type Client = { id: string; name: string; color: string; logo: string | null; contact: string; notes: string; status: string; created_by: string; created_at: number; updated_at: number; code: string | null; kind: "client" | "internal" | "personal"; sort_order: number; info: string };

export type Task = {
  id: string; number: number; client_id: string; title: string; status: TaskStatus; priority: Priority;
  due_date: string | null; tags: string; recurrence: string | null; created_by: string; created_at: number;
  updated_at: number; completed_at: number | null; deleted_at: number | null;
  team: string | null; kind: string; pending: string; images: number | null; start_date: string | null; done_date: string | null;
  status_changed_at: number | null; template_id: string | null;
};

export type TaskWithMeta = Task & { client_name: string; client_color: string; client_code: string | null; client_kind: string; client_sort: number; assignees: string[]; entry_count: number; minutes: number; last_entry_at: number | null;
  /** The team's own fields, by field id. */
  fields: Record<string, string> };

/** One change made to several ticked tasks (bulk edit). */
export type BulkPatch = { status?: string; due_date?: string | null; addAssignee?: string; removeAssignee?: string };

export type Entry = {
  id: string; task_id: string; author_id: string; type: EntryType; minutes: number | null; content: string;
  text: string; created_at: number; edited_at: number | null; deleted_at: number | null; deleted_by: string | null;
  images: string;
};

export type Page = {
  id: string; parent_id: string | null; kind: "page" | "database" | "row" | "note"; title: string; icon: string | null; cover: string | null;
  visibility: "workspace" | "private"; owner_id: string | null; position: number; full_width: number; small_text: number;
  font: string; locked: number; verified_until: number | null; created_by: string | null; created_at: number;
  updated_by: string | null; updated_at: number; trashed_at: number | null;
};

export type Level = "none" | "view" | "comment" | "edit" | "full";
export const LEVEL_RANK: Record<Level, number> = { none: 0, view: 1, comment: 2, edit: 3, full: 4 };

export type Activity = {
  id: number; user_id: string; action: string; client_id: string | null; task_id: string | null;
  page_id: string | null; entry_id: string | null; summary: string; meta: string; at: number;
};

// ---------- knowledge base ----------
export type NoteStatus = "inbox" | "drafting" | "finalized";
export const NOTE_STATUSES: { id: NoteStatus; label: string }[] = [
  { id: "inbox", label: "Inbox" }, { id: "drafting", label: "Drafting" }, { id: "finalized", label: "Finalized" },
];
export type KbGroup = { id: string; kind: "notebook" | "topic"; name: string; icon: string | null; color: string; created_by: string; created_at: number; count: number };
export type KbNote = {
  id: string; title: string; icon: string | null; status: NoteStatus; notebook_id: string | null; topics: string[]; archived: boolean; saved: boolean;
  image: string | null; preview: string; created_by: string | null; created_at: number; updated_at: number; updated_by: string | null; canEdit: boolean;
};
export type NoteMeta = { status: NoteStatus; notebook_id: string | null; topics: string[]; archived: boolean; saved: boolean; groups: KbGroup[] };
