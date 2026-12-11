import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { loadKb } from "@/lib/server/kb";
import { KbView, type KbViewId } from "@/components/kb/KbView";

export const metadata = { title: "Knowledge Base" };
const VIEWS = ["all", "inbox", "drafting", "finalized", "recent", "saved", "archived", "notebooks", "topics"];

export default async function Kb({ params }: { params: Promise<{ slug?: string[] }> }) {
  const me = await requireMe();
  const [view, groupId, ...rest] = (await params).slug ?? [];
  const { notes, groups } = loadKb(me);
  if (view === "group" && groupId && !rest.length) {
    if (!groups.some((g) => g.id === groupId)) notFound();
    return <KbView key={groupId} view="group" groupId={groupId} notes={notes} groups={groups} />;
  }
  if (view && (groupId || !VIEWS.includes(view))) notFound();
  return <KbView key={view ?? "home"} view={(view ?? "home") as KbViewId} notes={notes} groups={groups} />;
}
