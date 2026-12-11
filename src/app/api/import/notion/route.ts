import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/server/session";
import { importNotion } from "@/lib/server/notionimport";
import type { Role } from "@/lib/notionzip";

// Admin-only. ?dry=1 only says what would be imported.
export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return new NextResponse("Not signed in", { status: 401 });
  if (!me.is_admin) return new NextResponse("Admins only", { status: 403 });
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return new NextResponse("No file", { status: 400 });
  if (!/\.zip$/i.test(file.name)) return new NextResponse("Choose the .zip that Notion gave you", { status: 400 });
  if (file.size > 300 * 1024 * 1024) return new NextResponse("File is larger than 300 MB", { status: 413 });
  try {
    const raw = JSON.parse(String(fd.get("roles") ?? "{}"));
    const roles = Object.fromEntries(Object.entries(raw).filter(([, v]) => ["notes", "notebooks", "topics", "skip"].includes(v as string))) as Record<string, Role>;
    const summary = await importNotion(await file.arrayBuffer(), me.id, dry, roles);
    if (!dry) revalidatePath("/", "layout");
    return NextResponse.json(summary);
  } catch (e) {
    console.error("[notion import]", e);
    return new NextResponse(e instanceof Error ? e.message : "Import failed", { status: 400 });
  }
}
