import { NextResponse } from "next/server";
import { getMe } from "@/lib/server/session";
import { searchIndex } from "@/lib/search";
import { atLeast, pageLevel } from "@/lib/access";
import { get } from "@/lib/db";

export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return NextResponse.json([], { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const out = [];
  for (const h of searchIndex(q, 60)) {
    if (h.kind === "page" || h.kind === "row") {
      const p = get<{ trashed_at: number | null; icon: string | null; parent_id: string | null; kind: string }>("SELECT trashed_at, icon, parent_id, kind FROM pages WHERE id = ?", h.ref_id);
      if (!p || p.trashed_at || !atLeast(pageLevel(h.ref_id, me), "view")) continue;
      const parent = p.parent_id ? get<{ title: string }>("SELECT title FROM pages WHERE id = ?", p.parent_id)?.title : undefined;
      out.push({ ...h, href: `/p/${h.ref_id}`, icon: p.icon, subtitle: parent ? `in ${parent || "Untitled"}` : p.kind === "note" ? "Note" : undefined });
    } else if (h.kind === "task") {
      const t = get<{ number: number; deleted_at: number | null; client: string; status: string }>(
        "SELECT t.number, t.deleted_at, c.name AS client, t.status FROM tasks t JOIN clients c ON c.id = t.client_id WHERE t.id = ?", h.ref_id);
      if (!t || t.deleted_at) continue;
      out.push({ ...h, href: `/tasks/${h.ref_id}`, subtitle: `${t.client} · #${t.number}` });
    } else if (h.kind === "client") {
      out.push({ ...h, href: `/clients/${h.ref_id}`, subtitle: "Client" });
    }
    if (out.length >= 25) break;
  }
  return NextResponse.json(out);
}
