"use client";
// Keeps a copy of the latest check-ins in this browser (localStorage), refreshed every few minutes while Folio is open.
// If the server stops answering, the service worker shows /offline.html, which reads this copy.
import { useEffect } from "react";

export const BACKUP_KEY = "folio-checkins-backup";
const EVERY = 3 * 60_000;
const KEEP_DAYS = 14;

type Snapshot = { savedAt: number; day: string; teams: { team: string; name: string; daily: string; person: string; weekly: string }[] };
type Store = { latest: Snapshot; days: Record<string, Snapshot> };

async function save() {
  try {
    const res = await fetch("/api/checkins/snapshot", { cache: "no-store" });
    if (!res.ok) return;
    const snap = (await res.json()) as Snapshot;
    let store: Store | null = null;
    try { store = JSON.parse(localStorage.getItem(BACKUP_KEY) || "null"); } catch { store = null; }
    const days = { ...(store?.days ?? {}), [snap.day]: snap };
    for (const d of Object.keys(days).sort().slice(0, -KEEP_DAYS)) delete days[d];
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ latest: snap, days } satisfies Store));
  } catch { /* offline: keep the last copy */ }
}

export function CheckinBackup() {
  useEffect(() => {
    save();
    const id = setInterval(save, EVERY);
    const onVisible = () => document.visibilityState === "visible" && save();
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  return null;
}
