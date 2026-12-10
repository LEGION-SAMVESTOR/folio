import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { timeTrackingOn } from "@/lib/server/workconf";
import { activityHeat, dayData, minutesByDay } from "@/lib/server/queries";
import { get } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { dayRange, isValidDay, longDay, minutesLabel, monthDays, todayKey } from "@/lib/time";
import { PageShell } from "@/components/shell/PageShell";
import { ActivityList, DateNav, EntryTimeline, ExportButtons, Heatmap } from "@/components/worklog/DayViews";
import { PersonPicker } from "./PersonPicker";

export const metadata = { title: "My day" };

export default async function MyDay({ params, searchParams }: { params: Promise<{ date?: string[] }>; searchParams: Promise<{ person?: string }> }) {
  const me = await requireMe();
  const { date } = await params;
  const { person } = await searchParams;
  const day = date?.[0] ?? todayKey(TIMEZONE);
  if (!isValidDay(day)) notFound();
  const who = person && get("SELECT 1 FROM users WHERE id = ?", person) ? person : me.id;
  const whoName = who === me.id ? null : get<{ name: string }>("SELECT name FROM users WHERE id = ?", who)?.name;
  const { activity, entries } = dayData(day, { userId: who, viewerId: me.id });
  const other = activity.filter((a) => !a.action.startsWith("entry.created"));
  const minutes = entries.reduce((s, e) => s + (e.minutes ?? 0), 0);
  const month = day.slice(0, 7);
  const md = monthDays(month);
  const from = dayRange(md[0], TIMEZONE)[0], to = dayRange(md[md.length - 1], TIMEZONE)[1];
  const q = who === me.id ? "" : `?person=${who}`;
  const tasksTouched = new Set(entries.map((e) => e.task_id)).size;
  const clientsTouched = new Set(entries.map((e) => e.client_id)).size;
  return (
    <PageShell wide title={whoName ? `${whoName}'s day` : "My day"} icon={<CalendarDays size={28} />} subtitle={longDay(day)}
      actions={<><PersonPicker value={who} /><DateNav day={day} base="/day" query={q} /><ExportButtons href={`/api/export/entries?from=${day}&person=${who}`} /></>}>
      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          <div className="mb-6 grid grid-cols-3 gap-3">
            <Stat label="Entries" value={entries.length} />
            {timeTrackingOn() && <Stat label="Time logged" value={minutes ? minutesLabel(minutes) : "—"} />}
            <Stat label="Tasks · Clients" value={`${tasksTouched} · ${clientsTouched}`} />
          </div>
          <h2 className="mb-2 text-sm font-semibold text-muted">Work entries</h2>
          <EntryTimeline entries={entries} showAuthor={false} empty={who === me.id ? "No entries on this day. Open a task and use “Add entry” to log what you did." : "No entries on this day."} />
          <h2 className="mb-2 mt-8 text-sm font-semibold text-muted">Other activity</h2>
          <ActivityList items={other} showUser={false} />
        </div>
        <aside className="no-print flex flex-col gap-3">
          <Heatmap month={month} counts={activityHeat(from, to, who)} minutes={timeTrackingOn() ? minutesByDay(from, to, who) : undefined} selected={day} base="/day" query={q} />
          <p className="text-xs leading-relaxed text-faint">Darker days had more activity. Click any day to see what happened.</p>
        </aside>
      </div>
    </PageShell>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="card px-4 py-3"><div className="text-xs text-faint">{label}</div><div className="mt-0.5 text-xl font-semibold">{value}</div></div>;
}
