import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getMe } from "@/lib/server/session";
import { importWorkbook } from "@/lib/server/sheetimport";

// Admin-only, one-time import of the "WORK STATUS" sheet exported as .xlsx (File → Download → Microsoft Excel).
// ?dry=1 only previews what would be imported. Nothing is ever written back to the Google Sheet.
export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return new NextResponse("Not signed in", { status: 401 });
  if (!me.is_admin) return new NextResponse("Admins only", { status: 403 });
  const dry = new URL(req.url).searchParams.get("dry") === "1";
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return new NextResponse("No file", { status: 400 });
  if (!/\.xlsx$/i.test(file.name)) return new NextResponse("Export the sheet as .xlsx (File → Download → Microsoft Excel)", { status: 400 });
  if (file.size > 50 * 1024 * 1024) return new NextResponse("File is larger than 50 MB", { status: 413 });
  try {
    const summary = await importWorkbook(await file.arrayBuffer(), me.id, dry);
    if (!dry) revalidatePath("/", "layout");
    return NextResponse.json(summary);
  } catch (e) {
    console.error("[import]", e);
    return new NextResponse(e instanceof Error ? e.message : "Import failed", { status: 400 });
  }
}
