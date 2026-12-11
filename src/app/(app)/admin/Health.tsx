"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleAlert } from "lucide-react";
import { Avatar, cx, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import { clearProblem, sendTestAlert } from "@/app/actions/custom";
import type { HealthReport } from "@/lib/health";
import { relative } from "@/lib/time";

const gb = (n: number) => `${(n / 1024 ** 3).toFixed(n > 100 * 1024 ** 3 ? 0 : 1)} GB`;
const WHERE: Record<string, string> = { page: "A page didn't load", action: "Something couldn't be saved", browser: "A page broke in someone's browser", server: "The server" };

export function Health({ h }: { h: HealthReport }) {
  const { tz, userMap } = useSession();
  const { run } = useAction();
  const router = useRouter();
  useEffect(() => { const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), 30_000); return () => clearInterval(id); }, [router]);
  const ok = !h.issues.length;
  const used = h.disk ? 1 - h.disk.free / h.disk.total : 0;
  const failing = h.jobs.filter((j) => j.fails);

  return (
    <div className="flex flex-col gap-6">
      <section className={cx("flex items-start gap-3 rounded-[var(--radius-lg)] border p-5", ok ? "border-line bg-card" : "border-[color-mix(in_srgb,var(--danger)_45%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]")}>
        {ok ? <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-[var(--success)]" /> : <CircleAlert size={22} className="mt-0.5 shrink-0 text-danger" />}
        <div className="min-w-0 flex-1">
          <h3 className="text-[length:var(--text-lg)] font-semibold">{ok ? "Everything is working" : h.issues.length === 1 ? "One thing needs attention" : `${h.issues.length} things need attention`}</h3>
          {ok ? <p className="text-sm text-muted">If backups, the disk or the evening check-in have a problem, admins get a message in their Inbox.</p>
            : <ul className="mt-2 flex flex-col gap-2 text-sm">{h.issues.map((i) => <li key={i.key}><b>{i.title}.</b> {i.detail}</li>)}</ul>}
        </div>
      </section>

      <section className="card divide-y divide-[var(--border)]">
        <Row label="Last backup">{h.lastBackup ? <>{relative(h.lastBackup.created_at, tz)} <span className="text-muted">· {h.backups} kept{h.checkedAt ? ` · last checked ${relative(h.checkedAt, tz)}` : ""}</span></> : <span className="text-danger">None yet</span>}</Row>
        <Row label="Second copy">{h.extraDir ? <>Copied to <code>{h.extraDir}</code></> : <span className="text-muted">Not set up. If this computer's disk fails, the backups go with it. IT can set <code>BACKUP_EXTRA_DIR</code> to another drive.</span>}</Row>
        <Row label="Disk space">{h.disk ? (
          <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1"><span>{gb(h.disk.free)} free <span className="text-muted">of {gb(h.disk.total)}</span></span>
            <span className="h-1.5 w-40 overflow-hidden rounded-full bg-active" role="img" aria-label={`${Math.round(used * 100)}% used`}><span className={cx("block h-full", h.disk.free < 5 * 1024 ** 3 ? "bg-[var(--danger)]" : "bg-accent")} style={{ width: `${used * 100}%` }} /></span></div>
        ) : <span className="text-muted">Couldn't be read</span>}</Row>
        <Row label="Background jobs">{failing.length ? <ul className="flex flex-col gap-1">{failing.map((j) => <li key={j.name}><span className="font-medium text-danger">{j.name}</span> <span className="text-muted">failed {relative(j.failedAt!, tz)}: {j.error}</span></li>)}</ul>
          : h.jobs.length ? <span>All {h.jobs.length} running</span> : <span className="text-muted">Starting up</span>}</Row>
        <Row label="Online now">{h.online.length ? (
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">{h.online.map((o) => <span key={o.id} className="flex items-center gap-1.5"><Avatar user={userMap.get(o.id)} size={18} />{userMap.get(o.id)?.name}</span>)}</div>
        ) : <span className="text-muted">Nobody</span>}</Row>
        <Row label="Running since">{relative(h.startedAt, tz)} <span className="text-muted">· using {Math.round(h.memory / 1024 ** 2)} MB of memory{h.dev ? " · development mode (slower; IT should run the production build)" : ""}</span></Row>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-3"><h3 className="section-title">Problems</h3>
          {h.problems.length > 1 && <button className="btn ml-auto h-7 text-xs" onClick={() => run(() => clearProblem(null), "Cleared")}>Clear all</button>}</div>
        {!h.problems.length ? <p className="text-sm text-muted">No errors recorded.</p> : (
          <div className="card divide-y divide-[var(--border)]">
            {h.problems.map((p) => (
              <details key={p.id} className="group px-4 py-2.5 text-sm">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <AlertTriangle size={15} className="shrink-0 text-[var(--warning)]" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium" title={p.message}>{p.message}</span><span className="text-xs text-muted">{WHERE[p.source] ?? p.source}</span></span>
                  <span className="shrink-0 text-right text-xs text-muted">{relative(p.last_at, tz)}{p.count > 1 && <span className="block">{p.count} times</span>}</span>
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-[var(--radius-sm)] bg-subtle p-3 text-xs">{p.detail || "No more details."}</pre>
                <button className="btn btn-outline mt-2 h-7 text-xs" onClick={() => run(() => clearProblem(p.id), "Cleared")}>Clear</button>
              </details>
            ))}
          </div>
        )}
      </section>

      <p className="text-xs text-muted">IT can watch <code>/api/health</code>: it answers 200 when all is well and 503 when something is wrong. <button className="underline" onClick={() => run(() => sendTestAlert(), "Sent. Check your Inbox.")}>Send a test alert</button></p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3 text-sm"><div className="w-36 shrink-0 text-muted">{label}</div><div className="min-w-0 flex-1 max-sm:basis-full">{children}</div></div>;
}
