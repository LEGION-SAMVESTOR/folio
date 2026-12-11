import { getPrefs } from "@/lib/server/appearance";
import Link from "next/link";
import { CheckSquare } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listTasks } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { TaskViews } from "@/components/worklog/TaskViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";
import { TaskFilters } from "@/components/worklog/TaskFilters";
import { statusFilter } from "@/lib/server/taskfilter";

export const metadata = { title: "My tasks" };

export default async function MyTasks({ searchParams }: { searchParams: Promise<{ show?: string; status?: string; hold?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  const show = sp.show ?? "mine";
  const scope = show === "created" ? "created" : show === "assigned" ? "assigned" : "mine";
  const sf = await statusFilter(sp);
  const tasks = listTasks({ scope, userId: me.id, includeDone: false, ...sf });
  const tab = (id: string, label: string) => (
    <Link href={(() => { const q = new URLSearchParams(); if (id !== "mine") q.set("show", id); if (sp.status) q.set("status", sp.status); if (sp.hold) q.set("hold", sp.hold); const s = q.toString(); return s ? `/tasks?${s}` : "/tasks"; })()} data-on={show === id}>{label}</Link>
  );
  return (
    <PageShell title="My tasks" icon={<CheckSquare size={28} />} subtitle="Tasks you created or are assigned to" actions={<NewTaskButton />}>
      <TaskViews tasks={tasks} storageKey="folio-view-mytasks" defaultView={getPrefs(me.id).taskView}
        filters={<><div className="seg">{tab("mine", "All mine")}{tab("assigned", "Assigned")}{tab("created", "Created")}</div><TaskFilters mine hideHold={sf.hideHold} /></>} />
    </PageShell>
  );
}
