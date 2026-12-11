import { NextResponse } from "next/server";
import { getMe } from "@/lib/server/session";
import { atLeast, pageLevel } from "@/lib/access";
import { searchIndex } from "@/lib/search";

/** Ids of pages whose words match; the knowledge base screen keeps only the notes it already has. */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return NextResponse.json([], { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json(searchIndex(q, 1000).filter((h) => h.kind === "page" && atLeast(pageLevel(h.ref_id, me), "view")).map((h) => h.ref_id));
}
