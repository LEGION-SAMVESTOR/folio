"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "../session";

/** Remembered per browser so "Hide Hold" sticks between visits. */
export const HIDE_HOLD_COOKIE = "folio-hide-hold";

export function TaskFilters({ hideClient, mine, hideHold }: { hideClient?: boolean; mine?: boolean; hideHold?: boolean }) {
  const { users, orderedClients, statusesForTeam, teamList } = useSession();
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp.toString());
    if (v) n.set(k, v); else n.delete(k);
    router.replace(`${pathname}?${n.toString()}`);
  };
  useEffect(() => {
    const t = setTimeout(() => { if ((sp.get("q") ?? "") !== q) set("q", q); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {!mine && <input className="input h-8 max-w-[220px]" placeholder="Filter by title, code, note…" value={q} onChange={(e) => setQ(e.target.value)} />}
      {!mine && <select className="input h-8 w-auto" value={sp.get("person") ?? ""} onChange={(e) => set("person", e.target.value)}>
        <option value="">Everyone</option>
        {users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>}
      {!hideClient && !mine && (
        <select className="input h-8 w-auto" value={sp.get("client") ?? ""} onChange={(e) => set("client", e.target.value)}>
          <option value="">All clients</option>
          {orderedClients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}
        </select>
      )}
      {teamList.length > 1 && !mine && (
        <select className="input h-8 w-auto" value={sp.get("team") ?? ""} onChange={(e) => set("team", e.target.value)}>
          <option value="">All teams</option>
          {teamList.map((t) => <option key={t.id} value={t.id}>{t.id}</option>)}
        </select>
      )}
      <select className="input h-8 w-auto" value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)}>
        <option value="">Any status</option>
        <option value="active">Active tasks</option>
        {statusesForTeam(sp.get("team") || null).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      {sp.get("status") === "active" && <span className="text-xs text-muted">Confirmation, In Progress, To be Started, Preview Sent, Message Sent, Paused</span>}
      <label className="flex items-center gap-1.5 text-sm text-muted">
        <input type="checkbox" checked={!!hideHold} onChange={(e) => {
          document.cookie = `${HIDE_HOLD_COOKIE}=${e.target.checked ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
          set("hold", e.target.checked ? "hide" : "show");
        }} /> Hide Hold
      </label>
      {!mine && (
        <label className="flex items-center gap-1.5 text-sm text-muted" title="Normally only tasks not yet done or cancelled, plus tasks done today, are shown">
          <input type="checkbox" checked={sp.get("done") === "1"} onChange={(e) => set("done", e.target.checked ? "1" : "")} /> Include earlier done &amp; cancelled
        </label>
      )}
    </div>
  );
}
