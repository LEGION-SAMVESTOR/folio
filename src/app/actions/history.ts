"use server";
import { revalidatePath } from "next/cache";
import { requireMe } from "@/lib/server/session";
import { undoable } from "@/lib/undoable";
import { historyOf, lastUndoable, record, restoreChange, undoGroup, type Entity, type Seen, type UndoResult } from "@/lib/changes";
import { get, run } from "@/lib/db";

const refresh = () => revalidatePath("/", "layout");

async function undo__impl(group: string | null, seen: Seen): Promise<UndoResult> {
  const me = await requireMe();
  const target = group ?? lastUndoable(me);
  if (!target) throw new Error("Nothing to undo from the last hour");
  const r = undoGroup(target, me, seen ?? {});
  if (r.ok) refresh();
  return r;
}

async function restore__impl(changeId: number, seen: Seen): Promise<UndoResult> {
  const me = await requireMe();
  const r = restoreChange(Number(changeId), me, seen ?? {});
  if (r.ok) refresh();
  return r;
}

async function itemHistory__impl(entity: Entity, id: string) {
  const me = await requireMe();
  return historyOf(entity, id, me);
}

async function restoreComment__impl(id: string) {
  const me = await requireMe();
  const c = get<{ author_id: string; deleted_at: number | null }>("SELECT * FROM comments WHERE id = ?", id);
  if (!c?.deleted_at) return;
  if (c.author_id !== me.id && !me.is_admin) throw new Error("Only the author can restore it");
  run("UPDATE comments SET deleted_at = NULL WHERE id = ?", id);
  record(me.id, "comment", id, "trashed", true, false);
  refresh();
}

export const undo = undoable(undo__impl);
export const restoreValue = undoable(restore__impl);
export const itemHistory = undoable(itemHistory__impl);
export const restoreComment = undoable(restoreComment__impl);
