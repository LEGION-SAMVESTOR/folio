import { getPrefs } from "@/lib/server/appearance";
import Link from "next/link";
import { CheckSquare } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listTasks } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { TaskViews } from "@/components/worklog/TaskViews";
import { NewTaskButton } from "@/components/worklog/NewTaskDialog";
import { cx } from "@/lib/cx";

export const metadata = { title: "My tasks" };

export default async function MyTasks({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const me = await requireMe();
  const { show = "mine" } = await searchParams;
  const scope = show === "created" ? "created" : show === "assigned" ? "assigned" : "mine";
  const tasks = listTasks({ scope, userId: me.id, includeDone: false });
  const tab = (id: string, label: string) => (
    <Link href={id === "mine" ? "/tasks" : `/tasks?show=${id}`} className={cx("btn", show === id && "bg-active font-medium")}>{label}</Link>
  );
  return (
    <PageShell title="My tasks" icon={<CheckSquare size={28} />} subtitle="Tasks you created or are assigned to" actions={<NewTaskButton />}>
      <div className="mb-2 flex gap-1">{tab("mine", "All mine")}{tab("assigned", "Assigned to me")}{tab("created", "Created by me")}</div>
      <TaskViews tasks={tasks} storageKey="folio-view-mytasks" defaultView={getPrefs(me.id).taskView} />
    </PageShell>
  );
}
