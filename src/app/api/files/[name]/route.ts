import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getMe } from "@/lib/server/session";
import { UPLOAD_DIR } from "@/lib/config";
import { get } from "@/lib/db";

export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const me = await getMe();
  if (!me) return new NextResponse("Not signed in", { status: 401 });
  const { name } = await params;
  if (!/^[a-z0-9]+(\.[a-z0-9]+)?$/.test(name)) return new NextResponse("Bad name", { status: 400 });
  const file = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(file)) return new NextResponse("Not found", { status: 404 });
  const meta = get<{ mime: string; original_name: string; size: number }>("SELECT mime, original_name, size FROM uploads WHERE file_name = ?", name);
  const stat = fs.statSync(file);
  const mime = meta?.mime || "application/octet-stream";
  const inline = /^(image|video|audio)\//.test(mime) || mime === "application/pdf";
  const headers: Record<string, string> = {
    "content-type": mime,
    "cache-control": "private, max-age=31536000, immutable",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(meta?.original_name ?? name)}`,
    "accept-ranges": "bytes",
    "x-content-type-options": "nosniff",
  };
  if (!inline) headers["content-security-policy"] = "sandbox";
  const range = req.headers.get("range");
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m?.[1] ? Number(m[1]) : 0;
    const end = m?.[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
    const stream = fs.createReadStream(file, { start, end });
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${stat.size}`, "content-length": String(end - start + 1) } });
  }
  return new NextResponse(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, { headers: { ...headers, "content-length": String(stat.size) } });
}
