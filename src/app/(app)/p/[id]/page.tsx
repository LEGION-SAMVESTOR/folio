import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { all, get } from "@/lib/db";
import { pageLevel } from "@/lib/access";
import { breadcrumbs, getPage, isFavorite, viewInfo } from "@/lib/server/queries";
import { recordView } from "@/lib/activity";
import { loadDatabase } from "@/lib/server/database";
import type { CommentRow } from "@/app/actions/social";
import { noteMeta } from "@/lib/server/kb";
import { PageView } from "./PageView";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = get<{ title: string }>("SELECT title FROM pages WHERE id = ?", id);
  return { title: p?.title || "Untitled" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  const page = getPage(id);
  if (!page) notFound();
  const level = pageLevel(id, me);
  if (level === "none") notFound();
  recordView("page", id, me.id);
  const children = all<{ id: string; title: string; icon: string | null; kind: string }>(
    "SELECT id, title, icon, kind FROM pages WHERE parent_id = ? AND trashed_at IS NULL AND kind != 'row' ORDER BY position", id);
  const comments = all<CommentRow>(
    "SELECT id, parent_id, author_id, body, created_at, edited_at, resolved_at FROM comments WHERE target_type = 'page' AND target_id = ? AND deleted_at IS NULL ORDER BY created_at", id);
  const backlinks = all<{ id: string; title: string; icon: string | null }>(
    `SELECT p.id, p.title, p.icon FROM docs d JOIN pages p ON 'page:' || p.id = d.name
     WHERE d.state LIKE ? AND p.id != ? AND p.trashed_at IS NULL LIMIT 20`, `%${id}%`, id);
  const database = page.kind === "database" ? loadDatabase(id, me) : null;
  const parentDb = page.kind === "row" && page.parent_id ? loadDatabase(page.parent_id, me, page.id) : null;
  return (
    <PageView
      page={page}
      level={level}
      crumbs={breadcrumbs(id)}
      childPages={children}
      comments={comments}
      backlinks={backlinks}
      favorite={isFavorite(me.id, "page", id)}
      views={viewInfo("page", id)}
      database={database}
      rowContext={parentDb}
      note={page.kind === "note" ? noteMeta(id, me) : null}
    />
  );
}
