import { getPrefs } from "@/lib/server/appearance";
import { Users } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listTasks } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { TaskViews } from "@/components/worklog/TaskViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";
import { TaskFilters } from "@/components/worklog/TaskFilters";
import { statusFilter } from "@/lib/server/taskfilter";

export const metadata = { title: "All tasks" };

export default async function AllTasks({ searchParams }: { searchParams: Promise<{ person?: string; client?: string; status?: string; q?: string; done?: string; team?: string; hold?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  const sf = await statusFilter(sp);
  const tasks = listTasks({ scope: "all", userId: me.id, personId: sp.person, clientId: sp.client, team: sp.team, kind: "work", q: sp.q, includeDone: sp.done === "1", ...sf });
  return (
    <PageShell wide title="All tasks" icon={<Users size={28} />} subtitle="Everyone's tasks. You can open any of them; only the creator and assignees can edit." actions={<NewTaskButton />}>
      <TaskFilters hideHold={sf.hideHold} />
      <TaskViews tasks={tasks} storageKey="folio-view-alltasks" defaultGroup="client" defaultView={getPrefs(me.id).taskView} />
    </PageShell>
  );
}
