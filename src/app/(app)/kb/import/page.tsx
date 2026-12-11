import { FileInput } from "lucide-react";
import { notFound } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { PageShell } from "@/components/shell/PageShell";
import { NotionImport } from "@/components/kb/NotionImport";

export const metadata = { title: "Import from Notion" };

export default async function ImportPage() {
  const me = await requireMe();
  if (!me.is_admin) notFound();
  return <PageShell title="Import from Notion" icon={<FileInput size={24} />} narrow><NotionImport /></PageShell>;
}
