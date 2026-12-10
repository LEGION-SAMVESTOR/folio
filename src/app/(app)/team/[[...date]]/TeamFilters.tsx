"use client";
import { usePathname, useRouter } from "next/navigation";
import { cx } from "@/components/ui";
import { useSession } from "@/components/session";

export function TeamFilters({ by, client, person, team, clients }: { by: string; client: string; person: string; team: string; clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const { users, teamList } = useSession();
  const set = (k: string, v: string) => {
    const u = new URL(location.href);
    if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
    router.push(`${path}${u.search}`);
  };
  return (
    <div className="no-print flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Group by</span>
      <div className="flex rounded-md border border-line p-0.5">
        {[["client", "Client cards"], ["person", "Person"], ["time", "Time"]].map(([id, label]) => (
          <button key={id} onClick={() => set("by", id === "client" ? "" : id)} className={cx("rounded px-2.5 py-1", by === id ? "bg-active font-medium" : "text-muted hover:bg-hover")}>{label}</button>
        ))}
      </div>
      {teamList.length > 1 && (
        <select className="input h-8 w-auto" value={team} onChange={(e) => set("team", e.target.value)}>
          <option value="">All teams</option>{teamList.map((t) => <option key={t.id} value={t.id}>{t.id}</option>)}
        </select>
      )}
      <select className="input h-8 w-auto" value={client} onChange={(e) => set("client", e.target.value)}>
        <option value="">All clients</option>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <select className="input h-8 w-auto" value={person} onChange={(e) => set("person", e.target.value)}>
        <option value="">Everyone</option>
        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
    </div>
  );
}
