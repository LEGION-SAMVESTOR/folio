import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { timeTrackingOn } from "@/lib/server/workconf";
import { activityHeat, clientTimeline, listTasks, minutesByDay } from "@/lib/server/queries";
import { get } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { dayRange, minutesLabel, monthDays, todayKey } from "@/lib/time";
import type { User } from "@/lib/types";
import { Avatar } from "@/components/ui";
import { TaskViews } from "@/components/worklog/TaskViews";
import { EntryTimeline, Heatmap } from "@/components/worklog/DayViews";

export default async function Person({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  const u = get<User>("SELECT * FROM users WHERE id = ?", id);
  if (!u) notFound();
  const tasks = listTasks({ scope: "mine", userId: me.id, personId: id });
  const entries = clientTimeline({ authorId: id, from: Date.now() - 14 * 86400000, limit: 200, viewerId: me.id });
  const today = todayKey(TIMEZONE);
  const month = today.slice(0, 7);
  const md = monthDays(month);
  const from = dayRange(md[0], TIMEZONE)[0], to = dayRange(md[md.length - 1], TIMEZONE)[1];
  const mins = timeTrackingOn() ? minutesByDay(from, to, id) : {};
  const monthMinutes = Object.values(mins).reduce((a, b) => a + b, 0);
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pb-24 pt-12 md:px-12">
      <div className="mb-8 flex items-center gap-4">
        <Avatar user={u} size={56} />
        <div>
          <h1 className="text-[32px] font-bold leading-tight">{u.name}{u.id === me.id && <span className="ml-2 text-base font-normal text-faint">(you)</span>}</h1>
          <div className="text-sm text-muted">{u.is_admin ? "Admin · " : ""}{tasks.filter((t) => t.status !== "done").length} open tasks · {timeTrackingOn() ? <>{monthMinutes ? minutesLabel(monthMinutes) : "0m"} logged this month · </> : null}<Link className="underline" href={`/day?person=${u.id}`}>See their day</Link></div>
        </div>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        <div className="min-w-0">
          <h2 className="mb-2 text-sm font-semibold text-muted">Tasks</h2>
          <TaskViews tasks={tasks} storageKey="folio-view-person" />
          <h2 className="mb-2 mt-10 text-sm font-semibold text-muted">Last 14 days of entries</h2>
          <EntryTimeline entries={entries} showAuthor={false} />
        </div>
        <aside><Heatmap month={month} counts={activityHeat(from, to, id)} minutes={timeTrackingOn() ? mins : undefined} base="/day" query={`?person=${id}`} /></aside>
      </div>
    </div>
  );
}
