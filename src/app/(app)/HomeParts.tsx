"use client";
import { Megaphone } from "lucide-react";
import { useSession } from "@/components/session";
import { renderCommentBody } from "@/components/worklog/Comments";
import { relative } from "@/lib/time";

export function HomeGreeting({ name }: { name: string }) {
  const { tz } = useSession();
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: tz }).format(new Date()));
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const date = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date());
  return (
    <div>
      <div className="text-sm text-muted">{date}</div>
      <h1 className="text-[32px] font-bold">{part}, {name.split(" ")[0]}</h1>
    </div>
  );
}

export function Announcements({ items }: { items: { id: string; body: string; created_by: string; created_at: number }[] }) {
  const { userMap, tz } = useSession();
  if (!items.length) return null;
  return (
    <div className="mt-5 flex flex-col gap-2">
      {items.map((a) => (
        <div key={a.id} className="flex gap-3 rounded-lg border border-[rgba(223,171,1,0.4)] bg-[rgba(223,171,1,0.1)] px-4 py-3 text-sm">
          <Megaphone size={16} className="mt-0.5 shrink-0 text-[#dfab01]" />
          <div className="min-w-0 flex-1 whitespace-pre-wrap">{renderCommentBody(a.body)}</div>
          <span className="shrink-0 text-xs text-faint">{userMap.get(a.created_by)?.name} · {relative(a.created_at, tz)}</span>
        </div>
      ))}
    </div>
  );
}
