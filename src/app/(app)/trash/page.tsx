import { Trash2 } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { myTrash, trashItems } from "@/lib/server/trash";
import { PageShell } from "@/components/shell/PageShell";
import { TrashList } from "./TrashList";

export const metadata = { title: "Trash" };

export default async function Trash() {
  const me = await requireMe();
  const mine = Object.values(myTrash(me)).reduce((n, list) => n + list.length, 0);
  return (
    <PageShell title="Trash" icon={<Trash2 size={28} />} subtitle="Put deleted things back, or delete them for good">
      <TrashList items={trashItems(me)} mine={mine} />
    </PageShell>
  );
}
