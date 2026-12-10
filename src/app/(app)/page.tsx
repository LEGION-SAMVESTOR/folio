import Link from "next/link";
import { requireMe } from "@/lib/server/session";
import { timeTrackingOn } from "@/lib/server/workconf";
import { activeAnnouncements, activityHeat, activityRange, clientTimeline, listTasks, minutesByDay } from "@/lib/server/queries";
import { all } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { dayRange, minutesLabel, monthDays, todayKey } from "@/lib/time";
import { TaskViews } from "@/components/worklog/TaskViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";
import { ActivityList, Heatmap } from "@/components/worklog/DayViews";
import { HomeGreeting, Announcements } from "./HomeParts";

export const metadata = { title: "Home" };

export default async function Home() {
  const me = await requireMe();
  const today = todayKey(TIMEZONE);
  const [from, to] = dayRange(today, TIMEZONE);
  const mine = listTasks({ scope: "mine", userId: me.id });
  const open = mine.filter((t) => t.status !== "done");
  const focus = open.filter((t) => t.due_date && t.due_date <= today);
  const myEntriesToday = clientTimeline({ authorId: me.id, from, to, viewerId: me.id });
  const minutesToday = myEntriesToday.reduce((s, e) => s + (e.minutes ?? 0), 0);
  const recent = activityRange({ from: Date.now() - 3 * 86400000, to: Date.now() + 1000 }).filter((a) => a.action !== "task.viewed").slice(-25).reverse();
  const month = today.slice(0, 7);
  const md = monthDays(month);
  const mFrom = dayRange(md[0], TIMEZONE)[0], mTo = dayRange(md[md.length - 1], TIMEZONE)[1];
  const recentPages = all<{ id: string; title: string; icon: string | null; at: number }>(
    `SELECT p.id, p.title, p.icon, max(v.at) AS at FROM views_log v JOIN pages p ON p.id = v.target_id
     WHERE v.target_type = 'page' AND v.user_id = ? AND p.trashed_at IS NULL GROUP BY p.id ORDER BY at DESC LIMIT 6`, me.id);
  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 pb-24 pt-12 md:px-12">
      <HomeGreeting name={me.name} />
      <Announcements items={activeAnnouncements()} />
      <div className="mt-6 grid gap-3 sm:grid-cols-4">
        <Stat href="/tasks" label="My open tasks" value={open.length} />
        <Stat href="/tasks" label="Due today / overdue" value={focus.length} warn={focus.length > 0} />
        <Stat href={`/day/${today}`} label="Entries today" value={myEntriesToday.length} />
        {timeTrackingOn() ? <Stat href={`/day/${today}`} label="Logged today" value={minutesToday ? minutesLabel(minutesToday) : "0m"} /> : <Stat href={`/day/${today}`} label="Entries today" value={myEntriesToday.length} />}
      </div>
      {recentPages.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-2 text-sm font-semibold text-muted">Recently visited</h2>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recentPages.map((p) => (
              <Link key={p.id} href={`/p/${p.id}`} className="card flex h-[90px] w-[150px] shrink-0 flex-col justify-between p-3 hover:bg-hover">
                <span className="text-2xl">{p.icon ?? "📄"}</span><span className="truncate text-sm font-medium">{p.title || "Untitled"}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-muted">My tasks</h2>
            <NewTaskButton className="btn" />
          </div>
          <TaskViews tasks={open.slice(0, 40)} storageKey="folio-view-home" />
          <h2 className="mb-2 mt-10 text-sm font-semibold text-muted">Recent team activity</h2>
          <ActivityList items={recent} />
        </div>
        <aside className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted">My activity</h2>
          <Heatmap month={month} counts={activityHeat(mFrom, mTo, me.id)} minutes={timeTrackingOn() ? minutesByDay(mFrom, mTo, me.id) : undefined} selected={today} base="/day" />
        </aside>
      </div>
    </div>
  );
}

function Stat({ label, value, href, warn }: { label: string; value: React.ReactNode; href: string; warn?: boolean }) {
  return (
    <Link href={href} className="card px-4 py-3 hover:bg-hover">
      <div className="text-xs text-faint">{label}</div>
      <div className={`mt-0.5 text-2xl font-semibold ${warn ? "text-[#e03e3e]" : ""}`}>{value}</div>
    </Link>
  );
}
