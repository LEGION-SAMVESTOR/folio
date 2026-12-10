import { Building2 } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { listClients } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { ClientsGrid, NewClientButton } from "./ClientsGrid";

export const metadata = { title: "Clients" };

export default async function Clients() {
  await requireMe();
  const clients = listClients();
  return (
    <PageShell wide title="Clients" icon={<Building2 size={28} />} subtitle="Pick a client to see its tasks and the full history of work done for it" actions={<NewClientButton />}>
      <ClientsGrid clients={clients} />
    </PageShell>
  );
}
