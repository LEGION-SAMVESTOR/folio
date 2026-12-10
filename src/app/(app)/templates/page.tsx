import { LayoutTemplate } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { TEMPLATES } from "@/lib/server/templates";
import { PageShell } from "@/components/shell/PageShell";
import { TemplateGrid } from "./TemplateGrid";

export const metadata = { title: "Templates" };

export default async function Templates() {
  await requireMe();
  return (
    <PageShell title="Templates" icon={<LayoutTemplate size={28} />} subtitle="Start a new page from a ready-made layout">
      <TemplateGrid templates={TEMPLATES.map(({ id, title, icon, description }) => ({ id, title, icon, description }))} />
    </PageShell>
  );
}
