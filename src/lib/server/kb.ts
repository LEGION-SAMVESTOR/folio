// Knowledge base: notes are ordinary pages (kind "note") with a status, a notebook and topics.
import { all, get } from "../db";
import { atLeast, pageLevel } from "../access";
import type { KbGroup, KbNote, NoteMeta, NoteStatus } from "../types";

type Me = { id: string; is_admin: number };

/** Every note this person can open, newest edit first, plus the notebooks and topics with how many (unarchived) notes each holds. */
export function loadKb(me: Me): { notes: KbNote[]; groups: KbGroup[] } {
  const tags = new Map<string, string[]>();
  for (const t of all<{ page_id: string; topic_id: string }>("SELECT nt.page_id, nt.topic_id FROM kb_note_topics nt JOIN kb_groups g ON g.id = nt.topic_id WHERE g.trashed_at IS NULL")) {
    (tags.get(t.page_id) ?? tags.set(t.page_id, []).get(t.page_id)!).push(t.topic_id);
  }
  const saved = new Set(all<{ target_id: string }>("SELECT target_id FROM favorites WHERE user_id = ? AND target_type = 'note'", me.id).map((f) => f.target_id));
  const notes = all<{
    id: string; title: string; icon: string | null; status: NoteStatus; notebook_id: string | null; archived_at: number | null; image: string | null; preview: string | null;
    created_by: string | null; created_at: number; updated_at: number; updated_by: string | null; locked: number;
  }>(
    `SELECT p.id, p.title, p.icon, n.status, g.id AS notebook_id, n.archived_at, n.image, substr(d.text, 1, 320) AS preview, p.created_by, p.created_at, p.updated_at, p.updated_by, p.locked
     FROM pages p JOIN kb_notes n ON n.page_id = p.id LEFT JOIN docs d ON d.name = 'page:' || p.id LEFT JOIN kb_groups g ON g.id = n.notebook_id AND g.trashed_at IS NULL
     WHERE p.kind = 'note' AND p.trashed_at IS NULL ORDER BY p.updated_at DESC`,
  ).flatMap(({ archived_at, preview, locked, ...n }): KbNote[] => {
    const level = pageLevel(n.id, me);
    if (!atLeast(level, "view")) return [];
    return [{ ...n, topics: tags.get(n.id) ?? [], archived: !!archived_at, saved: saved.has(n.id), preview: (preview ?? "").replace(/\s+/g, " ").trim(), canEdit: atLeast(level, "edit") && !locked }];
  });
  return { notes, groups: kbGroups(notes) };
}

function kbGroups(notes: Pick<KbNote, "notebook_id" | "topics" | "archived">[]): KbGroup[] {
  const count = new Map<string, number>();
  for (const n of notes) {
    if (n.archived) continue;
    for (const id of [n.notebook_id, ...n.topics]) if (id) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return all<Omit<KbGroup, "count">>("SELECT id, kind, name, icon, color, created_by, created_at FROM kb_groups WHERE trashed_at IS NULL ORDER BY name COLLATE NOCASE")
    .map((g) => ({ ...g, count: count.get(g.id) ?? 0 }));
}

export function noteMeta(pageId: string, me: Me): NoteMeta | null {
  const n = get<{ status: NoteStatus; notebook_id: string | null; archived_at: number | null }>("SELECT * FROM kb_notes WHERE page_id = ?", pageId);
  if (!n) return null;
  const groups = kbGroups([]);
  return {
    status: n.status, notebook_id: groups.some((g) => g.id === n.notebook_id) ? n.notebook_id : null, archived: !!n.archived_at, groups,
    topics: all<{ topic_id: string }>("SELECT topic_id FROM kb_note_topics WHERE page_id = ?", pageId).map((t) => t.topic_id).filter((id) => groups.some((g) => g.id === id)),
    saved: !!get("SELECT 1 FROM favorites WHERE user_id = ? AND target_type = 'note' AND target_id = ?", me.id, pageId),
  };
}
