"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, NotebookPen, Printer } from "lucide-react";
import { Avatar, cx } from "../ui";
import { useSession } from "../session";
import { ClientChip, EntryTypeChip } from "./chips";
import { activityIcon, describeActivity } from "./activity";
import { BlockRenderer } from "../editor/BlockRenderer";
import type { ActivityRow, TimelineEntry } from "@/lib/server/queries";
import { addDays, addMonths, dateTime, dayKey, dayLabel, minutesLabel, monthDays, monthLabel, relative, timeOfDay, todayKey, weekday } from "@/lib/time";

/** One entry card as it appears in timelines (client timeline, day history). */
export function EntryRow({ e, showClient = true, showAuthor = true }: { e: TimelineEntry; showClient?: boolean; showAuthor?: boolean }) {
  const { userMap, tz } = useSession();
  const author = userMap.get(e.author_id);
  return (
    <div className="relative flex gap-3 pb-5 pl-1">
      <div className="w-[66px] shrink-0 whitespace-nowrap pt-0.5 text-right text-xs tabular-nums text-muted">{timeOfDay(e.created_at, tz)}</div>
      <div className="relative flex w-4 shrink-0 justify-center">
        <span className="absolute bottom-[-20px] top-5 w-px bg-[var(--border)]" />
        <span className="mt-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg)]" style={{ background: e.client_color }} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {showAuthor && <span className="flex items-center gap-1.5 font-medium"><Avatar user={author} size={18} />{author?.name ?? "Someone"}</span>}
          {showClient && <ClientChip name={e.client_name} color={e.client_color} />}
          <Link href={`/tasks/${e.task_id}#entry-${e.id}`} className="font-medium hover:underline">#{e.task_number} {e.task_title}</Link>
          <EntryTypeChip type={e.type} />
          {e.minutes ? <span className="chip bg-subtle text-muted">{minutesLabel(e.minutes)}</span> : null}
          {e.edited_at ? <span className="text-xs text-faint" title="Written at the time on the left; edited later">edited {dateTime(e.edited_at, tz)}</span> : null}
        </div>
        <div className="entry-card mt-1 rounded-[var(--radius)] border border-line bg-card px-3 py-2">
          <BlockRenderer json={e.content} fallback={<span className="whitespace-pre-wrap">{e.text}</span>} />
        </div>
      </div>
    </div>
  );
}

/** Entries grouped by local day, newest day first. */
export function EntryTimeline({ entries, showClient = true, showAuthor = true, empty }: { entries: TimelineEntry[]; showClient?: boolean; showAuthor?: boolean; empty?: React.ReactNode }) {
  const { tz } = useSession();
  if (!entries.length) return <div className="empty"><NotebookPen size={22} /><div className="text-sm">{empty ?? "No entries yet."}</div></div>;
  const groups = new Map<string, TimelineEntry[]>();
  for (const e of entries) {
    const k = dayKey(e.created_at, tz);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(e);
  }
  return (
    <div className="flex flex-col gap-4">
      {[...groups.entries()].map(([day, list]) => {
        const mins = list.reduce((s, e) => s + (e.minutes ?? 0), 0);
        return (
          <section key={day}>
            <div className="sticky top-0 z-[5] mb-2 flex items-center gap-2 bg-bg/95 py-1.5 backdrop-blur">
              <Link href={`/team/${day}`} className="text-sm font-semibold hover:underline">{dayLabel(day, tz)}</Link>
              <span className="text-xs text-faint">{list.length} {list.length === 1 ? "entry" : "entries"}{mins ? ` · ${minutesLabel(mins)}` : ""}</span>
            </div>
            {list.map((e) => <EntryRow key={e.id} e={e} showClient={showClient} showAuthor={showAuthor} />)}
          </section>
        );
      })}
    </div>
  );
}

/** Non-entry activity (status changes, tasks created, pages edited, comments) in time order. */
export function ActivityList({ items, showUser = true, compact }: { items: ActivityRow[]; showUser?: boolean; compact?: boolean }) {
  const { userMap, tz } = useSession();
  if (!items.length) return <div className="text-sm text-muted">Nothing else happened.</div>;
  if (compact) return (
    <ul className="flex flex-col gap-3 text-[13px] leading-snug">
      {items.map((a) => (
        <li key={a.id} className="flex gap-2.5">
          <Avatar user={userMap.get(a.user_id)} size={20} />
          <div className="min-w-0 flex-1"><span className="font-medium">{userMap.get(a.user_id)?.name}</span> {describeActivity(a, userMap)}
            <div className="mt-0.5 text-xs text-muted" suppressHydrationWarning>{a.client_name ? `${a.client_name} · ` : ""}{relative(a.at, tz)}</div></div>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="panel overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
      {items.map((a, i) => {
        const time = timeOfDay(a.at, tz);
        const same = i > 0 && timeOfDay(items[i - 1].at, tz) === time;
        return (
          <div key={a.id} className={cx("flex items-center gap-3 px-3 py-2 text-sm", i > 0 && "border-t border-line")}>
            <span className="w-[66px] shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted">{same ? "" : time}</span>
            <span className="shrink-0 text-muted">{activityIcon(a.action)}</span>
            <span className="min-w-0 flex-1">
              {showUser && <span className="mr-1 inline-flex items-center gap-1 font-medium"><Avatar user={userMap.get(a.user_id)} size={16} />{userMap.get(a.user_id)?.name}</span>}
              {describeActivity(a, userMap)}
            </span>
            {a.client_name && <ClientChip name={a.client_name} color={a.client_color ?? "#999999"} className="max-sm:hidden" />}
          </div>
        );
      })}
    </div>
  );
}

/** Prev / today / next + date picker. `base` is the route prefix like "/day". */
export function DateNav({ day, base, query = "" }: { day: string; base: string; query?: string }) {
  const { tz } = useSession();
  const router = useRouter();
  const today = todayKey(tz);
  const go = (d: string) => router.push(`${base}/${d}${query}`);
  return (
    <div className="flex items-center gap-1">
      <button className="icon-btn" title="Previous day (←)" onClick={() => go(addDays(day, -1))}><ChevronLeft size={16} /></button>
      <input type="date" className="input w-[150px]" value={day} max={today} onChange={(e) => e.target.value && go(e.target.value)} />
      <button className="icon-btn" title="Next day (→)" disabled={day >= today} onClick={() => go(addDays(day, 1))}><ChevronRight size={16} /></button>
      {day !== today && <button className="btn btn-outline" onClick={() => go(today)}>Today</button>}
    </div>
  );
}

/** Month calendar with activity intensity per day. */
export function Heatmap({ month, counts, minutes, selected, base, query = "" }: {
  month: string; counts: Record<string, number>; minutes?: Record<string, number>; selected?: string; base: string; query?: string;
}) {
  const { tz } = useSession();
  const days = monthDays(month);
  const lead = (weekday(days[0]) + 6) % 7;
  const max = Math.max(1, ...Object.values(counts));
  const today = todayKey(tz);
  const prev = addMonths(month, -1), next = addMonths(month, 1);
  return (
    <div className="card mx-auto w-full max-w-[340px] p-4">
      <div className="mb-2 flex items-center justify-between text-sm">
        <Link href={`${base}/${prev}-01${query}`} className="icon-btn" aria-label="Previous month"><ChevronLeft size={14} /></Link>
        <span className="font-medium">{monthLabel(month)}</span>
        {next <= today.slice(0, 7) ? <Link href={`${base}/${next}-01${query}`} className="icon-btn" aria-label="Next month"><ChevronRight size={14} /></Link> : <span className="icon-btn opacity-30" aria-hidden><ChevronRight size={14} /></span>}
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <div key={i}>{d}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={`l${i}`} />)}
        {days.map((d) => {
          const n = counts[d] ?? 0;
          const future = d > today;
          const heat = n ? Math.round(20 + 62 * (n / max)) : 0;
          const m = minutes?.[d];
          return future ? (
            <div key={d} className="flex aspect-square items-center justify-center rounded text-[12px] text-faint opacity-60">{Number(d.slice(8))}</div>
          ) : (
            <Link key={d} href={`${base}/${d}${query}`} title={`${dayLabel(d, tz)}: ${n} ${n === 1 ? "action" : "actions"}${m ? ` · ${minutesLabel(m)}` : ""}`}
              className={cx("flex aspect-square items-center justify-center rounded text-[12px] tabular-nums hover:ring-1 hover:ring-[var(--border-strong)]", d === selected && "ring-2 ring-[var(--fg)]", d === today && "font-bold")}
              style={{ background: n ? `color-mix(in oklab, var(--accent) ${heat}%, var(--bg-subtle))` : "var(--bg-subtle)", color: heat > 55 ? "var(--accent-fg)" : undefined }}>
              {Number(d.slice(8))}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function ExportButtons({ href }: { href: string }) {
  return (
    <>
      <a className="btn btn-outline" href={href} download><Download size={14} />CSV</a>
      <button className="btn btn-outline" onClick={() => window.print()}><Printer size={14} />PDF</button>
    </>
  );
}

