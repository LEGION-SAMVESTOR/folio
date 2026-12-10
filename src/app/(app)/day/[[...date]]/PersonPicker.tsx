"use client";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "@/components/session";

export function PersonPicker({ value, allLabel }: { value: string; allLabel?: string }) {
  const { users, me } = useSession();
  const router = useRouter();
  const path = usePathname();
  return (
    <select className="input h-8 w-auto" value={value} onChange={(e) => {
      const v = e.target.value;
      const u = new URL(location.href);
      if (!v || (!allLabel && v === me.id)) u.searchParams.delete("person"); else u.searchParams.set("person", v);
      router.push(`${path}${u.search}`);
    }}>
      {allLabel && <option value="">{allLabel}</option>}
      {users.filter((x) => x.active).map((u) => <option key={u.id} value={u.id}>{u.id === me.id ? `${u.name} (me)` : u.name}</option>)}
    </select>
  );
}
