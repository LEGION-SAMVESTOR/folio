"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AtSign, Bell, Calendar, Check, CheckCheck, ClipboardCheck, Clock3, Inbox, MessageSquare, NotebookPen, HeartPulse, Repeat, UserPlus, UserRound, Zap } from "lucide-react";
import { Avatar, cx, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { markNotificationsRead } from "@/app/actions/social";
import { dayKey, dayLabel, relative } from "@/lib/time";
import { renderCommentBody } from "@/components/worklog/Comments";

type N = { id: string; kind: string; actor_id: string | null; target_type: string | null; target_id: string | null; title: string; body: string; created_at: number; read_at: number | null };
const ICON: Record<string, typeof Bell> = { mention: AtSign, assigned: UserPlus, comment: MessageSquare, entry: NotebookPen, reminder: Clock3, status: Repeat, due: Calendar, account: UserRound, review: ClipboardCheck, health: HeartPulse, rule: Zap };
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

export function InboxList({ items, showAll }: { items: N[]; showAll: boolean }) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const router = useRouter();
  const href = (n: N) => n.target_type === "task" ? `/tasks/${n.target_id}` : n.target_type === "page" ? `/p/${n.target_id}` : n.target_type === "admin" ? "/admin" : n.target_type === "health" ? "/admin?tab=health" : n.target_type === "checkins" ? "/checkins?review=1" : n.target_type === "client" ? `/clients/${n.target_id}` : "#";
  const groups = new Map<string, N[]>();
  for (const n of items) { const k = dayKey(n.created_at, tz); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(n); }
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <div className="seg"><Link href="/inbox" data-on={!showAll}>Unread</Link><Link href="/inbox?show=all" data-on={showAll}>All</Link></div>
        {items.some((n) => !n.read_at) && <button className="btn btn-outline ml-auto" onClick={() => run(() => markNotificationsRead("all"))}><CheckCheck size={14} />Mark all read</button>}
      </div>
      {!items.length && <div className="empty"><Inbox size={22} /><div className="font-medium text-fg">{showAll ? "No notifications yet" : "You're all caught up"}</div><div className="text-sm">Mentions, new assignments and replies will show up here.</div></div>}
      {[...groups.entries()].map(([day, list]) => (
        <section key={day} className="mb-5">
          <h2 className="section-title mb-2">{dayLabel(day, tz)}</h2>
          <div className="panel overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
          {list.map((n, i) => {
            const Icon = ICON[n.kind] ?? Bell;
            return (
            <div key={n.id} className={cx("group relative flex items-start gap-3 px-4 py-3 hover:bg-hover", i > 0 && "border-t border-line", !n.read_at && "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-[var(--accent)]")}>
              {n.actor_id ? (
                <div className="relative shrink-0">
                  <Avatar user={userMap.get(n.actor_id)} size={30} />
                  <span className="absolute -bottom-1 -right-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-line bg-elevated"><Icon size={10} /></span>
                </div>
              ) : <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-subtle"><Icon size={15} /></span>}
              <button className="min-w-0 flex-1 text-left" onClick={async () => {
                if (!n.read_at) await run(() => markNotificationsRead([n.id]));
                router.push(href(n));
              }}>
                <div className="text-sm">{n.actor_id ? <><b>{userMap.get(n.actor_id)?.name}</b> {n.title}</> : <b>{cap(n.title)}</b>}</div>
                {n.body && <div className="mt-0.5 line-clamp-2 text-sm text-muted">{renderCommentBody(n.body)}</div>}
                <div className="mt-0.5 text-xs text-faint">{relative(n.created_at, tz)}</div>
              </button>
              {!n.read_at && <button className="icon-btn opacity-0 group-hover:opacity-100" title="Mark read" onClick={() => run(() => markNotificationsRead([n.id]))}><Check size={14} /></button>}
            </div>
            );
          })}
          </div>
        </section>
      ))}
    </>
  );
}
