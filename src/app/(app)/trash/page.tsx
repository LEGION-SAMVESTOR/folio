import { Trash2 } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { all } from "@/lib/db";
import { atLeast, pageLevel } from "@/lib/access";
import { PageShell } from "@/components/shell/PageShell";
import { TrashList } from "./TrashList";

export const metadata = { title: "Trash" };

export default async function Trash() {
  const me = await requireMe();
  const pages = all<{ id: string; title: string; icon: string | null; kind: string; trashed_at: number; trashed_by: string | null; parent_title: string | null }>(
    `SELECT p.id, p.title, p.icon, p.kind, p.trashed_at, p.trashed_by, pp.title AS parent_title FROM pages p LEFT JOIN pages pp ON pp.id = p.parent_id
     WHERE p.trashed_at IS NOT NULL AND (pp.id IS NULL OR pp.trashed_at IS NULL) ORDER BY p.trashed_at DESC LIMIT 500`,
  ).filter((p) => atLeast(pageLevel(p.id, me), "edit"));
  const tasks = all<{ id: string; title: string; number: number; client_name: string; deleted_at: number }>(
    `SELECT t.id, t.title, t.number, c.name AS client_name, t.deleted_at FROM tasks t JOIN clients c ON c.id = t.client_id
     WHERE t.deleted_at IS NOT NULL AND (t.created_by = ? OR ? = 1) ORDER BY t.deleted_at DESC LIMIT 300`, me.id, me.is_admin);
  return (
    <PageShell title="Trash" icon={<Trash2 size={28} />} subtitle="Restore pages and tasks, or delete pages for good">
      <TrashList pages={pages} tasks={tasks} />
    </PageShell>
  );
}
