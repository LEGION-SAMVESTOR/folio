import { Lock } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listTasks } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { TaskViews } from "@/components/worklog/TaskViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";

export const metadata = { title: "Personal to-dos" };

export default async function Todos({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const me = await requireMe();
  const sp = await searchParams;
  const tasks = listTasks({ scope: "created", userId: me.id, kind: "personal", includeDone: sp.done === "1" });
  return (
    <PageShell title="Personal to-dos" icon={<Lock size={26} />} subtitle="Only you can see these. They never show up in check-ins, team history or search for others."
      actions={<NewTaskButton personal label="New to-do" />}>
      <TaskViews tasks={tasks} storageKey="folio-view-todos" defaultGroup="due" hideClient />
    </PageShell>
  );
}
