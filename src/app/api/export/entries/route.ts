import { getMe } from "@/lib/server/session";
import { clientTimeline } from "@/lib/server/queries";
import { all } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { dayKey, dayRange, isValidDay, minutesLabel, timeOfDay, todayKey } from "@/lib/time";

export async function GET(req: Request) {
  const me = await getMe();
  if (!me) return new Response("Sign in first", { status: 401 });
  const u = new URL(req.url);
  const fromDay = u.searchParams.get("from") ?? todayKey(TIMEZONE);
  const toDay = u.searchParams.get("to") ?? fromDay;
  if (!isValidDay(fromDay) || !isValidDay(toDay)) return new Response("Bad date", { status: 400 });
  const from = dayRange(fromDay, TIMEZONE)[0];
  const to = dayRange(toDay, TIMEZONE)[1];
  const entries = clientTimeline({
    from, to,
    clientId: u.searchParams.get("client") || undefined,
    authorId: u.searchParams.get("person") || undefined,
    type: u.searchParams.get("type") || undefined,
    limit: 50000,
  }).reverse();
  const users = new Map(all<{ id: string; name: string }>("SELECT id, name FROM users").map((x) => [x.id, x.name]));
  const fmt = u.searchParams.get("format") ?? "csv";
  const name = `folio-entries-${fromDay}${toDay !== fromDay ? `-to-${toDay}` : ""}`;
  if (fmt === "md") {
    let md = `# Work log ${fromDay}${toDay !== fromDay ? ` → ${toDay}` : ""}\n`;
    let lastDay = "";
    for (const e of entries) {
      const d = dayKey(e.created_at, TIMEZONE);
      if (d !== lastDay) { md += `\n## ${d}\n\n`; lastDay = d; }
      md += `- **${timeOfDay(e.created_at, TIMEZONE)}** ${users.get(e.author_id) ?? ""} · ${e.client_name} · #${e.task_number} ${e.task_title}${e.minutes ? ` · ${minutesLabel(e.minutes)}` : ""}\n  ${e.text.replace(/\n+/g, " ").trim()}\n`;
    }
    return new Response(md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${name}.md"` } });
  }
  const esc = (s: unknown) => { const v = String(s ?? ""); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const rows = [["Date", "Time", "Person", "Client", "Task #", "Task", "Type", "Minutes", "Entry"].join(",")];
  for (const e of entries) {
    rows.push([dayKey(e.created_at, TIMEZONE), timeOfDay(e.created_at, TIMEZONE), users.get(e.author_id), e.client_name, e.task_number, e.task_title, e.type, e.minutes ?? "", e.text].map(esc).join(","));
  }
  return new Response("﻿" + rows.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
}
