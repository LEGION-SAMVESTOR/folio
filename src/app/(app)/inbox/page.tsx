import { Inbox as InboxIcon } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { all } from "@/lib/db";
import { PageShell } from "@/components/shell/PageShell";
import { InboxList } from "./InboxList";

export const metadata = { title: "Inbox" };

export default async function Inbox({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireMe();
  const { show } = await searchParams;
  const items = all<{ id: string; kind: string; actor_id: string | null; target_type: string | null; target_id: string | null; title: string; body: string; created_at: number; read_at: number | null }>(
    `SELECT * FROM notifications WHERE user_id = ? ${show === "all" ? "" : "AND read_at IS NULL"} ORDER BY created_at DESC LIMIT 300`, me.id);
  return (
    <PageShell narrow title="Inbox" icon={<InboxIcon size={28} />} subtitle="Mentions, assignments, replies, reminders and updates on your tasks">
      <InboxList items={items} showAll={show === "all"} />
    </PageShell>
  );
}
