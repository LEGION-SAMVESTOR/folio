import Link from "next/link";
import { ArrowRight } from "lucide-react";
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
  const open = mine.filter((t) => t.status !== "done" && t.status !== "cancelled");
  const focus = open.filter((t) => t.due_date && t.due_date <= today);
  const myEntriesToday = clientTimeline({ authorId: me.id, from, to, viewerId: me.id });
  const minutesToday = myEntriesToday.reduce((s, e) => s + (e.minutes ?? 0), 0);
  const recent = activityRange({ from: Date.now() - 3 * 86400000, to: Date.now() + 1000 }).filter((a) => a.action !== "task.viewed").slice(-8).reverse();
  const month = today.slice(0, 7);
  const md = monthDays(month);
  const mFrom = dayRange(md[0], TIMEZONE)[0], mTo = dayRange(md[md.length - 1], TIMEZONE)[1];
  const recentPages = all<{ id: string; title: string; icon: string | null; at: number }>(
    `SELECT p.id, p.title, p.icon, max(v.at) AS at FROM views_log v JOIN pages p ON p.id = v.target_id
     WHERE v.target_type = 'page' AND v.user_id = ? AND p.trashed_at IS NULL GROUP BY p.id ORDER BY at DESC LIMIT 6`, me.id);
  const hold = open.filter((t) => t.status === "hold");
  const doing = open.filter((t) => t.status !== "hold");
  const overdue = focus.filter((t) => t.due_date! < today).length, due = focus.length - overdue;
  const n = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`;
  return (
    <div className="page-shell">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <HomeGreeting name={me.name} />
          <p className="mt-1.5 text-muted [&_a]:text-fg [&_a]:underline [&_a]:decoration-[var(--border-strong)] [&_a]:underline-offset-4 hover:[&_a]:decoration-[var(--fg)]">
            {overdue > 0 && <><span className="font-medium text-danger">{overdue} overdue</span>, </>}
            {due > 0 ? <span className="font-medium text-fg">{due} due today</span> : overdue > 0 ? "nothing else due today" : "Nothing due today"}
            {" · "}<Link href="/tasks">{n(doing.length, "task", "tasks")} on your plate</Link>
            {" · "}<Link href={`/day/${today}`}>{myEntriesToday.length ? n(myEntriesToday.length, "entry", "entries") : "no entries"} logged today{timeTrackingOn() && minutesToday ? `, ${minutesLabel(minutesToday)}` : ""}</Link>
          </p>
        </div>
        <NewTaskButton />
      </div>
      <Announcements items={activeAnnouncements()} />
      <div className="mt-7 grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <TaskViews tasks={doing.slice(0, 40)} storageKey="folio-view-home" filters={<h2 className="section-title">My tasks</h2>} />
          {(hold.length > 0 || doing.length > 40) && (
            <Link href="/tasks" className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
              {[doing.length > 40 && `${doing.length - 40} more`, hold.length > 0 && `${hold.length} on hold`].filter(Boolean).join(" and ")} in My tasks <ArrowRight size={14} />
            </Link>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-6 max-xl:grid max-xl:grid-cols-1 md:max-xl:grid-cols-2">
          <Heatmap month={month} counts={activityHeat(mFrom, mTo, me.id)} minutes={timeTrackingOn() ? minutesByDay(mFrom, mTo, me.id) : undefined} selected={today} base="/day" />
          <section className="card p-4">
            <h2 className="section-title mb-3">Team activity</h2>
            <ActivityList items={recent} compact />
          </section>
          {recentPages.length > 0 && (
            <section className="card p-4">
              <h2 className="section-title mb-2">Recent pages</h2>
              {recentPages.map((p) => (
                <Link key={p.id} href={`/p/${p.id}`} className="-mx-2 flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-sm hover:bg-hover">
                  <span className="w-5 text-center">{p.icon ?? "📄"}</span><span className="truncate">{p.title || "Untitled"}</span>
                </Link>
              ))}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
