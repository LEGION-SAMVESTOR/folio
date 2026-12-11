import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { loadStatuses, timeTrackingOn } from "@/lib/server/workconf";
import { shownByDefault } from "@/lib/workcfg";
import { clientTimeline, isFavorite, listTasks } from "@/lib/server/queries";
import { get } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { dayRange, isValidDay, todayKey } from "@/lib/time";
import type { Client } from "@/lib/types";
import { cx } from "@/lib/cx";
import { TaskViews } from "@/components/worklog/TaskViews";
import { EntryTimeline } from "@/components/worklog/DayViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";
import { ClientHeader, ClientAbout, TimelineFilters } from "./ClientParts";
import { ClientInfoTab } from "./ClientInfoTab";
import { loadKb } from "@/lib/server/kb";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: get<{ name: string }>("SELECT name FROM clients WHERE id = ?", id)?.name ?? "Client" };
}

export default async function ClientPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; person?: string; type?: string; from?: string; to?: string; done?: string }>;
}) {
  const me = await requireMe();
  const { id } = await params;
  const sp = await searchParams;
  const client = get<Client>("SELECT * FROM clients WHERE id = ?", id);
  if (!client) notFound();
  const tab = sp.tab === "timeline" ? "timeline" : sp.tab === "about" ? "about" : "tasks";
  const allTasks = listTasks({ scope: "all", userId: me.id, clientId: id, includeDone: true });
  const stats = {
    open: allTasks.filter((t) => t.status !== "done" && t.status !== "cancelled").length,
    done: allTasks.filter((t) => t.status === "done").length,
    minutes: timeTrackingOn() ? allTasks.reduce((s, t) => s + t.minutes, 0) : 0,
    entries: allTasks.reduce((s, t) => s + t.entry_count, 0),
  };
  const tabLink = (t: string, label: string) => (
    <Link href={`/clients/${id}${t === "tasks" ? "" : `?tab=${t}`}`} className={cx("border-b-2 px-1 pb-2 text-sm", tab === t ? "border-[var(--fg)] font-medium" : "border-transparent text-muted hover:text-[var(--fg)]")}>{label}</Link>
  );
  let body: React.ReactNode;
  if (tab === "tasks") {
    const statuses = loadStatuses(), today = todayKey(TIMEZONE), todayStart = dayRange(today, TIMEZONE)[0];
    const tasks = sp.done ? allTasks : allTasks.filter((t) => shownByDefault(t, statuses, today, todayStart));
    body = (
      <>
        <TaskViews tasks={tasks} storageKey="folio-view-client" defaultView="board" defaultGroup="status" hideClient
          filters={<Link className="btn btn-outline text-[13px]" href={sp.done ? `/clients/${id}` : `/clients/${id}?done=1`}>{sp.done ? "Hide earlier done" : "Show earlier done"}</Link>} />
      </>
    );
  } else if (tab === "timeline") {
    const from = sp.from && isValidDay(sp.from) ? dayRange(sp.from, TIMEZONE)[0] : undefined;
    const to = sp.to && isValidDay(sp.to) ? dayRange(sp.to, TIMEZONE)[1] : undefined;
    const entries = clientTimeline({ clientId: id, authorId: sp.person || undefined, type: sp.type || undefined, from, to, limit: 1500, viewerId: me.id });
    const q = new URLSearchParams({ client: id, ...(sp.person ? { person: sp.person } : {}), ...(sp.type ? { type: sp.type } : {}), from: sp.from ?? "2000-01-01", to: sp.to ?? "2100-01-01" });
    body = (
      <>
        <TimelineFilters clientId={id} person={sp.person ?? ""} type={sp.type ?? ""} from={sp.from ?? ""} to={sp.to ?? ""} exportHref={`/api/export/entries?${q}`} count={entries.length} minutes={timeTrackingOn() ? entries.reduce((s, e) => s + (e.minutes ?? 0), 0) : 0} />
        <div className="mt-4"><EntryTimeline entries={entries} showClient={false} empty="No entries match. Entries are added inside tasks." /></div>
      </>
    );
  } else {
    body = (
      <>
        <ClientInfoTab clientId={id} info={client.info} notes={loadKb(me).notes.filter((n) => !n.archived).map((n) => ({ id: n.id, title: n.title }))} editable={client.kind !== "internal" || !!me.is_admin} />
        <ClientAbout client={client} />
      </>
    );
  }
  return (
    <div className="page-shell">
      <ClientHeader client={client} stats={stats} favorite={isFavorite(me.id, "client", id)} actions={<><Link className="btn btn-outline" href={`/templates?client=${id}`}>Use a template</Link><NewTaskButton clientId={id} /></>} />
      <nav className="no-print mb-5 mt-6 flex gap-5 border-b border-line">{tabLink("tasks", `Tasks (${stats.open} open)`)}{tabLink("timeline", `Timeline (${stats.entries})`)}{tabLink("about", "Info")}</nav>
      {body}
    </div>
  );
}
