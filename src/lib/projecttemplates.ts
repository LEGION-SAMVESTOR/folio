// Project templates: a set of tasks made in one go. Shared with the browser.
export type TemplateTask = { title: string; assignees: string[]; start: number; due: number | null; priority: string; note: string };
export type ProjectTemplate = { id: string; name: string; description: string; team: string | null; tasks: TemplateTask[]; created_by: string | null };

export function cleanTasks(v: unknown): TemplateTask[] {
  const n = (x: unknown) => Math.min(365, Math.max(0, Math.round(Number(x) || 0)));
  return (Array.isArray(v) ? v.slice(0, 60) : []).map((t) => ({
    title: String(t?.title ?? "").trim().slice(0, 250), assignees: (Array.isArray(t?.assignees) ? t.assignees : []).map(String).slice(0, 20),
    start: n(t?.start), due: t?.due === null || t?.due === undefined || t?.due === "" ? null : n(t.due),
    priority: ["low", "medium", "high", "urgent"].includes(t?.priority) ? t.priority : "medium", note: String(t?.note ?? "").trim().slice(0, 500),
  })).filter((t) => t.title);
}

/** "{name}" in a task title is filled in; otherwise the name goes in front. */
export function taskTitle(title: string, name: string): string {
  const n = name.trim();
  if (title.includes("{name}")) return title.replaceAll("{name}", n).replace(/\s+/g, " ").replace(/^[\s:–-]+|[\s:–-]+$/g, "");
  return n ? `${n}: ${title}` : title;
}
