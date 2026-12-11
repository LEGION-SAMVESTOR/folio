import { Building2 } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listClients } from "@/lib/server/queries";
import { loadStatuses, timeTrackingOn } from "@/lib/server/workconf";
import { all } from "@/lib/db";
import { PageShell } from "@/components/shell/PageShell";
import { ClientsGrid, NewClientButton } from "./ClientsGrid";

export const metadata = { title: "Clients" };

export default async function Clients() {
  await requireMe();
  const clients = listClients();
  // how each client's unfinished work is split between statuses, for the bar on their row
  const statuses = loadStatuses().filter((s) => s.kind === "open");
  const counts = all<{ client_id: string; status: string; n: number }>("SELECT client_id, status, count(*) AS n FROM tasks WHERE deleted_at IS NULL AND kind != 'personal' GROUP BY client_id, status");
  const mix: Record<string, { id: string; label: string; color: string; n: number }[]> = {};
  for (const s of statuses) for (const c of counts) if (c.status === s.id) (mix[c.client_id] ??= []).push({ id: s.id, label: s.label, color: s.color, n: c.n });
  return (
    <PageShell title="Clients" icon={<Building2 size={28} />} subtitle="Open a client to see its tasks and everything done for it" actions={<NewClientButton />}>
      <ClientsGrid clients={clients} mix={mix} timeTracking={timeTrackingOn()} />
    </PageShell>
  );
}
