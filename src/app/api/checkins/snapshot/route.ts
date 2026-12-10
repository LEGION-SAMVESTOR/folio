import { NextResponse } from "next/server";
import { getMe } from "@/lib/server/session";
import { checkinSnapshot } from "@/lib/server/checkinSnapshot";

export const dynamic = "force-dynamic";

/** Latest check-ins for the browser's offline copy. */
export async function GET() {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  return NextResponse.json(checkinSnapshot(), { headers: { "cache-control": "no-store" } });
}
