import { LayoutTemplate } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { TEMPLATES } from "@/lib/server/templates";
import { PageShell } from "@/components/shell/PageShell";
import { all } from "@/lib/db";
import { cleanTasks, type ProjectTemplate } from "@/lib/projecttemplates";
import { TemplateGrid } from "./TemplateGrid";
import { ProjectTemplates } from "./ProjectTemplates";

export const metadata = { title: "Templates" };

export default async function Templates({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireMe();
  const client = (await searchParams).client ?? null;
  const items = all<Omit<ProjectTemplate, "tasks"> & { tasks: string }>("SELECT id, name, description, team, tasks, created_by FROM project_templates ORDER BY name COLLATE NOCASE").map((t) => ({ ...t, tasks: cleanTasks(JSON.parse(t.tasks)) }));
  return (
    <PageShell title="Templates" icon={<LayoutTemplate size={28} />} subtitle="Start a project or a page from a ready-made one">
      <ProjectTemplates items={items} client={client} />
      <h2 className="section-title mb-3 mt-10">Page templates</h2>
      <TemplateGrid templates={TEMPLATES.map(({ id, title, icon, description }) => ({ id, title, icon, description }))} />
    </PageShell>
  );
}
