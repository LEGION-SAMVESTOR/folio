import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { get } from "@/lib/db";
import { loadTaskPage } from "@/lib/server/taskpage";
import { recordView } from "@/lib/activity";
import { TaskDetail } from "./TaskDetail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = get<{ title: string }>("SELECT title FROM tasks WHERE id = ?", id);
  return { title: t?.title ?? "Task" };
}

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMe();
  const { id } = await params;
  const data = loadTaskPage(id, me);
  if (!data) notFound();
  recordView("task", id, me.id);
  return <TaskDetail {...data} />;
}
