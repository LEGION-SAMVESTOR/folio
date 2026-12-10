import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getMe } from "@/lib/server/session";
import { UPLOAD_DIR } from "@/lib/config";
import { now, run, uid } from "@/lib/db";

const MAX = 200 * 1024 * 1024; // 200 MB

export async function POST(req: Request) {
  const me = await getMe();
  if (!me) return new NextResponse("Not signed in", { status: 401 });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return new NextResponse("No file", { status: 400 });
  if (file.size > MAX) return new NextResponse("File is larger than 200 MB", { status: 413 });
  const id = uid();
  const ext = path.extname(file.name).toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 10);
  const fileName = `${id}${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, fileName), Buffer.from(await file.arrayBuffer()));
  run("INSERT INTO uploads (id, file_name, original_name, mime, size, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)",
    id, fileName, file.name.slice(0, 255), file.type || "application/octet-stream", file.size, me.id, now());
  return NextResponse.json({ url: `/api/files/${fileName}`, name: file.name });
}
