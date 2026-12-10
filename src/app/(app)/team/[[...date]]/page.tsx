import Link from "next/link";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { activityHeat, dayData, listClients, listUsers, minutesByDay } from "@/lib/server/queries";
import { TIMEZONE } from "@/lib/config";
import { dayRange, isValidDay, longDay, minutesLabel, monthDays, todayKey } from "@/lib/time";
import { PageShell } from "@/components/shell/PageShell";
import { ActivityList, DateNav, EntryTimeline, ExportButtons, Heatmap } from "@/components/worklog/DayViews";
import { Avatar } from "@/components/ui";
import { cx } from "@/lib/cx";
import { ClientChip } from "@/components/worklog/chips";
import { TeamFilters } from "./TeamFilters";
import { ClientSummaryCards } from "@/components/worklog/ClientSummary";
import { buildClientSummaries } from "@/lib/summary";
import { timeTrackingOn } from "@/lib/server/workconf";
import { dayLabel } from "@/lib/time";

export const metadata = { title: "Team day" };

export default async function TeamDay({ params, searchParams }: { params: Promise<{ date?: string[] }>; searchParams: Promise<{ by?: string; client?: string; person?: string; team?: string }> }) {
  const me = await requireMe();
  const { date } = await params;
  const sp = await searchParams;
  const day = date?.[0] ?? todayKey(TIMEZONE);
  if (!isValidDay(day)) notFound();
  const by = sp.by === "person" ? "person" : sp.by === "time" ? "time" : "client";
  const tt = timeTrackingOn();
  const { activity: allActivity, entries } = dayData(day, { clientId: sp.client || undefined, userId: sp.person || undefined, viewerId: me.id, team: sp.team || undefined });
  const activity = sp.team ? allActivity.filter((a) => entries.some((e) => e.task_id === a.task_id) || (a.task_id && JSON.parse(a.meta || "{}").team === sp.team)) : allActivity;
  const users = listUsers(true);
  const clients = listClients();
  const minutes = entries.reduce((s, e) => s + (e.minutes ?? 0), 0);
  const month = day.slice(0, 7);
  const md = monthDays(month);
  const from = dayRange(md[0], TIMEZONE)[0], to = dayRange(md[md.length - 1], TIMEZONE)[1];
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
  const query = qs ? `?${qs}` : "";
  const exportHref = `/api/export/entries?from=${day}${sp.client ? `&client=${sp.client}` : ""}${sp.person ? `&person=${sp.person}` : ""}`;

  const groups: { key: string; head: React.ReactNode; entries: typeof entries; other: typeof activity }[] = [];
  if (by === "person") {
    const ids = [...new Set([...entries.map((e) => e.author_id), ...activity.map((a) => a.user_id)])];
    for (const id of ids) {
      const u = users.find((x) => x.id === id);
      const es = entries.filter((e) => e.author_id === id);
      const m = es.reduce((s, e) => s + (e.minutes ?? 0), 0);
      groups.push({
        key: id,
        head: <><Avatar user={u} size={24} /><Link href={`/day/${day}?person=${id}`} className="hover:underline">{u?.name ?? "Unknown"}</Link><span className="text-xs font-normal text-faint">{es.length} entries{tt && m ? ` · ${minutesLabel(m)}` : ""}</span></>,
        entries: es,
        other: activity.filter((a) => a.user_id === id && a.action !== "entry.created"),
      });
    }
  }

  return (
    <PageShell wide title="Team day" icon={<Users size={28} />} subtitle={longDay(day)}
      actions={<><DateNav day={day} base="/team" query={query} /><ExportButtons href={exportHref} /></>}>
      <TeamFilters by={by} client={sp.client ?? ""} person={sp.person ?? ""} team={sp.team ?? ""} clients={clients.map((c) => ({ id: c.id, name: c.code ? `${c.code} · ${c.name}` : c.name }))} />
      <div className="mb-6 mt-4 flex flex-wrap gap-6 text-sm text-muted">
        <span><b className="text-[var(--text)]">{entries.length}</b> entries</span>
        {tt && <span><b className="text-[var(--text)]">{minutes ? minutesLabel(minutes) : "0m"}</b> logged</span>}
        <span><b className="text-[var(--text)]">{new Set(entries.map((e) => e.author_id)).size}</b> people</span>
        <span><b className="text-[var(--text)]">{new Set(entries.map((e) => e.client_id)).size}</b> clients</span>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          {by === "client" ? (
            <ClientSummaryCards dayLabel={dayLabel(day, TIMEZONE)}
              cards={buildClientSummaries(entries, activity, new Map(clients.map((c) => [c.id, { name: c.name, code: c.code, kind: c.kind, color: c.color }])))} />
          ) : by === "time" ? (
            <>
              <EntryTimeline entries={entries} empty="No entries logged on this day." />
              <h2 className="mb-2 mt-8 text-sm font-semibold text-muted">Other activity</h2>
              <ActivityList items={activity.filter((a) => a.action !== "entry.created")} />
            </>
          ) : groups.length ? groups.map((g) => (
            <section key={g.key} className="mb-8">
              <h2 className="mb-3 flex items-center gap-2 border-b border-line pb-2 text-base font-semibold">{g.head}</h2>
              {g.entries.length > 0 && <EntryTimeline entries={g.entries} showAuthor={by !== "person"} showClient />}
              {g.other.length > 0 && <div className={cx(g.entries.length > 0 && "mt-1")}><ActivityList items={g.other} showUser={by !== "person"} /></div>}
            </section>
          )) : <div className="py-16 text-center text-sm text-muted">Nothing was logged on this day.</div>}
        </div>
        <aside className="no-print">
          <Heatmap month={month} counts={activityHeat(from, to)} minutes={tt ? minutesByDay(from, to) : undefined} selected={day} base="/team" query={query} />
        </aside>
      </div>
    </PageShell>
  );
}
