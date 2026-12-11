import { healthIssues } from "@/lib/health";

/** For IT's monitoring: 200 when all is well, 503 when something needs attention. Says nothing private. */
export const dynamic = "force-dynamic";
export function GET() {
  try {
    const bad = healthIssues().filter((i) => i.level === "bad").map((i) => i.key);
    return Response.json({ ok: !bad.length, problems: bad }, { status: bad.length ? 503 : 200, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, problems: ["database"] }, { status: 503 });
  }
}
