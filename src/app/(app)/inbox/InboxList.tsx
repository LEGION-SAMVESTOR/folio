"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCheck } from "lucide-react";
import { Avatar, cx, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { markNotificationsRead } from "@/app/actions/social";
import { dayKey, dayLabel, relative } from "@/lib/time";
import { renderCommentBody } from "@/components/worklog/Comments";

type N = { id: string; kind: string; actor_id: string | null; target_type: string | null; target_id: string | null; title: string; body: string; created_at: number; read_at: number | null };
const ICON: Record<string, string> = { mention: "@", assigned: "👥", comment: "💬", entry: "📝", reminder: "⏰", status: "🔁", due: "📅", account: "👤", review: "📋" };

export function InboxList({ items, showAll }: { items: N[]; showAll: boolean }) {
  const { userMap, tz } = useSession();
  const { run } = useAction();
  const router = useRouter();
  const href = (n: N) => n.target_type === "task" ? `/tasks/${n.target_id}` : n.target_type === "page" ? `/p/${n.target_id}` : n.target_type === "admin" ? "/admin" : n.target_type === "checkins" ? "/checkins?review=1" : n.target_type === "client" ? `/clients/${n.target_id}` : "#";
  const groups = new Map<string, N[]>();
  for (const n of items) { const k = dayKey(n.created_at, tz); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(n); }
  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <Link href="/inbox" className={cx("btn", !showAll && "bg-active font-medium")}>Unread</Link>
        <Link href="/inbox?show=all" className={cx("btn", showAll && "bg-active font-medium")}>All</Link>
        {items.some((n) => !n.read_at) && <button className="btn ml-auto" onClick={() => run(() => markNotificationsRead("all"))}><CheckCheck size={14} />Mark all read</button>}
      </div>
      {!items.length && <div className="py-16 text-center text-sm text-muted">{showAll ? "No notifications yet." : "You're all caught up."}</div>}
      {[...groups.entries()].map(([day, list]) => (
        <section key={day} className="mb-5">
          <div className="mb-1 text-xs font-semibold text-faint">{dayLabel(day, tz)}</div>
          {list.map((n) => (
            <div key={n.id} className={cx("group flex items-start gap-3 rounded-lg px-3 py-2.5 hover:bg-hover", !n.read_at && "bg-[rgba(35,131,226,0.06)]")}>
              <div className="relative">
                <Avatar user={n.actor_id ? userMap.get(n.actor_id) : null} size={28} />
                <span className="absolute -bottom-1 -right-1 rounded-full bg-bg px-0.5 text-[11px]">{ICON[n.kind] ?? "•"}</span>
              </div>
              <button className="min-w-0 flex-1 text-left" onClick={async () => {
                if (!n.read_at) await run(() => markNotificationsRead([n.id]));
                router.push(href(n));
              }}>
                <div className="text-sm"><b>{n.actor_id ? userMap.get(n.actor_id)?.name : "Folio"}</b> {n.title}</div>
                {n.body && <div className="mt-0.5 line-clamp-2 text-sm text-muted">{renderCommentBody(n.body)}</div>}
                <div className="mt-0.5 text-xs text-faint">{relative(n.created_at, tz)}</div>
              </button>
              {!n.read_at && <button className="icon-btn opacity-0 group-hover:opacity-100" title="Mark read" onClick={() => run(() => markNotificationsRead([n.id]))}><Check size={14} /></button>}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
