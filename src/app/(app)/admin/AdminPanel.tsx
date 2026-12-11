"use client";
import { useEffect, useState } from "react";
import { Copy, DatabaseBackup, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Avatar, cx, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import {
  addAnnouncement, addWebhook, backupNow, createApiToken, removeWebhook, restoreFromBackup, revokeApiToken, saveSetting,
  setAnnouncementActive,
} from "@/app/actions/admin";
import type { User } from "@/lib/types";
import { dateTime, relative } from "@/lib/time";
import type { BackupInfo } from "@/lib/backup";
import type { AccountInfo, SignupRequest } from "@/lib/server/accounts";
import { People } from "./People";
import { Health } from "./Health";
import { Fields } from "./Fields";
import { Automations } from "./Automations";
import { CheckinFormat } from "./CheckinFormat";
import type { HealthReport } from "@/lib/health";
import type { TaskField } from "@/lib/taskfields";
import type { Automation } from "@/lib/automation";
import type { CheckinFormatDef } from "@/lib/checkinformat";
import { WorkSetup, type WorkSetupProps } from "./WorkSetup";

const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const TABS = [["health", "Health"], ["people", "People"], ["work", "Work setup"], ["checkins", "Check-in format"], ["fields", "Task fields"], ["automations", "Automations"], ["workspace", "Workspace"], ["announcements", "Announcements"], ["backups", "Backups"], ["integrations", "Integrations"], ["network", "Network"]] as const;

export function AdminPanel(p: {
  tab?: string; health: HealthReport; fields: TaskField[]; automations: Automation[]; format: CheckinFormatDef; today: string;
  work: WorkSetupProps;
  users: User[]; accounts: AccountInfo[]; requests: SignupRequest[]; settings: { workspace_name: string; allow_self_signup: string };
  announcements: any[]; backups: BackupInfo[]; backupExtra: string; webhooks: any[]; tokens: any[];
  lan: { url: string; qr: string }[]; storage: { db: number; uploads: number }; stats: { k: string; n: number }[];
}) {
  const [tab, setTab] = useState(TABS.find(([id]) => id === p.tab)?.[0] ?? "people");
  useEffect(() => { const t = TABS.find(([id]) => id === p.tab)?.[0]; if (t) setTab(t); }, [p.tab]);
  return (
    <>
      <nav className="mb-6 flex flex-wrap gap-x-5 gap-y-2 border-b border-line">
        {TABS.map(([t, label]) => <button key={t} onClick={() => { setTab(t); history.replaceState(null, "", `/admin?tab=${t}`); }} className={cx("shrink-0 border-b-2 px-1 pb-2 text-sm", tab === t ? "border-[var(--fg)] font-medium" : "border-transparent text-muted hover:text-[var(--fg)]")}>{label}{t === "health" && p.health.issues.length > 0 && <span className="ml-1.5 rounded-full bg-[var(--danger)] px-1.5 text-[11px] font-semibold text-[var(--danger-fg)]">{p.health.issues.length}</span>}</button>)}
      </nav>
      <div className={tab === "checkins" ? "max-w-[1180px]" : "max-w-[900px]"}>
        {tab === "health" && <Health h={p.health} />}
        {tab === "checkins" && <CheckinFormat key={JSON.stringify(p.format) + p.work.statuses.map((s) => s.id + s.inDaily).join()} initial={p.format} statuses={p.work.statuses} bullet={p.work.bullet} today={p.today} />}
        {tab === "fields" && <Fields fields={p.fields} />}
        {tab === "automations" && <Automations items={p.automations} />}
        {tab === "people" && <People users={p.users} accounts={p.accounts} requests={p.requests} />}
        {tab === "work" && <WorkSetup {...p.work} />}
        {tab === "workspace" && <Workspace settings={p.settings} storage={p.storage} stats={p.stats} />}
        {tab === "announcements" && <AnnouncementsAdmin items={p.announcements} />}
        {tab === "backups" && <Backups backups={p.backups} extra={p.backupExtra} />}
        {tab === "integrations" && <Integrations webhooks={p.webhooks} tokens={p.tokens} />}
        {tab === "network" && <Network lan={p.lan} />}
      </div>
    </>
  );
}

function Workspace({ settings, storage, stats }: { settings: { workspace_name: string; allow_self_signup: string }; storage: { db: number; uploads: number }; stats: { k: string; n: number }[] }) {
  const { run } = useAction();
  return (
    <div className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-sm"><span className="font-medium text-muted">Workspace name</span>
        <input className="input max-w-[320px]" defaultValue={settings.workspace_name} onBlur={(e) => e.target.value.trim() && e.target.value !== settings.workspace_name && run(() => saveSetting("workspace_name", e.target.value.trim()), "Saved")} />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" defaultChecked={settings.allow_self_signup === "1"} onChange={(e) => run(() => saveSetting("allow_self_signup", e.target.checked ? "1" : "0"), "Saved")} />
        Let new people ask for an account on the login screen (you still have to accept each one)
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map((s) => <div key={s.k} className="card px-4 py-3"><div className="text-xs capitalize text-faint">{s.k}</div><div className="text-xl font-semibold">{s.n}</div></div>)}
        <div className="card px-4 py-3"><div className="text-xs text-faint">Database file</div><div className="text-xl font-semibold">{fmtBytes(storage.db)}</div></div>
        <div className="card px-4 py-3"><div className="text-xs text-faint">Uploads</div><div className="text-xl font-semibold">{fmtBytes(storage.uploads)}</div></div>
      </div>
    </div>
  );
}

function AnnouncementsAdmin({ items }: { items: any[] }) {
  const { run } = useAction();
  const { userMap, tz } = useSession();
  const [body, setBody] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-2" onSubmit={async (e) => { e.preventDefault(); if (body.trim() && (await run(() => addAnnouncement(body.trim()), "Posted")) !== undefined) setBody(""); }}>
        <textarea className="input min-h-[80px]" placeholder="Announcement shown on everyone's Home page…" value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn btn-primary self-end" disabled={!body.trim()}>Post announcement</button>
      </form>
      {items.map((a) => (
        <div key={a.id} className={cx("card flex items-start gap-3 px-4 py-3", !a.active && "text-muted")}>
          <div className="min-w-0 flex-1 whitespace-pre-wrap text-sm">{a.body}<div className="mt-1 text-xs text-faint">{userMap.get(a.created_by)?.name} · {relative(a.created_at, tz)}</div></div>
          <button className="btn" onClick={() => run(() => setAnnouncementActive(a.id, !a.active))}>{a.active ? "Hide" : "Show again"}</button>
        </div>
      ))}
    </div>
  );
}

function Backups({ backups, extra }: { backups: BackupInfo[]; extra: string }) {
  const { run } = useAction();
  const { tz } = useSession();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" onClick={() => run(() => backupNow(), "Backup saved")}><DatabaseBackup size={14} />Back up now</button>
        <span className="text-sm text-muted">Automatic: hourly (kept 48), daily (kept 30). Saved in <code>data/backups</code>{extra ? <> and copied to <code>{extra}</code></> : <>. Set <code>BACKUP_EXTRA_DIR</code> in <code>.env</code> to also copy to another drive or NAS.</>}</span>
      </div>
      <div className="card divide-y divide-[var(--border)]">
        {!backups.length && <div className="px-4 py-3 text-sm text-faint">No backups yet — the first one runs within a minute of start-up.</div>}
        {backups.map((b) => (
          <div key={b.name} className="flex items-center gap-3 px-4 py-2 text-sm">
            <span className="chip bg-subtle capitalize">{b.kind}</span>
            <span className="flex-1">{dateTime(b.created_at, tz)}</span>
            <span className="text-faint">{fmtBytes(b.size)}</span>
            <button className="btn" onClick={() => {
              if (confirm(`Restore the backup from ${dateTime(b.created_at, tz)}?\n\nEverything changed since then will be replaced (a safety backup of the current data is taken first). Folio restarts and everyone reconnects.`)) run(() => restoreFromBackup(b.name), "Restoring… the page will reconnect");
            }}><RotateCcw size={13} />Restore</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Integrations({ webhooks, tokens }: { webhooks: any[]; tokens: any[] }) {
  const { run } = useAction();
  const { userMap, tz } = useSession();
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState("*");
  const [tokenName, setTokenName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">Webhooks</h3>
        <p className="text-sm text-muted">Folio POSTs JSON to these URLs on each matching event (e.g. <code>entry.created</code>, <code>task.completed</code>, or <code>*</code> for all).</p>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if ((await run(() => addWebhook(url, events), "Webhook added")) !== undefined) setUrl(""); }}>
          <input className="input flex-1" placeholder="http://192.168.1.20:4720/hooks/folio" value={url} onChange={(e) => setUrl(e.target.value)} />
          <input className="input w-[200px]" placeholder="events, comma separated" value={events} onChange={(e) => setEvents(e.target.value)} />
          <button className="btn btn-primary" disabled={!url}>Add</button>
        </form>
        {webhooks.map((w) => (
          <div key={w.id} className="flex items-center gap-3 text-sm"><code className="flex-1 truncate">{w.url}</code><span className="text-faint">{JSON.parse(w.events).join(", ")}</span>
            <button title="Delete" className="icon-btn" onClick={() => run(() => removeWebhook(w.id))}><Trash2 size={14} /></button></div>
        ))}
      </section>
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">API tokens</h3>
        <p className="text-sm text-muted">For scripts and other office apps. Send <code>Authorization: Bearer &lt;token&gt;</code> to <code>/api/v1/clients</code>, <code>/api/v1/tasks</code>, <code>/api/v1/entries</code> (GET to read, POST to add an entry).</p>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const t = await run(() => createApiToken(tokenName)); if (t) { setNewToken(t); setTokenName(""); } }}>
          <input className="input flex-1" placeholder="Token name, e.g. TimeTrack sync" value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
          <button className="btn btn-primary" disabled={!tokenName.trim()}>Create token</button>
        </form>
        {newToken && (
          <div className="rounded-lg border border-[rgba(15,157,88,0.4)] bg-[rgba(15,157,88,0.08)] p-3 text-sm">
            Copy this token now — it won't be shown again:
            <div className="mt-1 flex items-center gap-2"><code className="flex-1 break-all">{newToken}</code><button title="Copy" className="icon-btn" onClick={() => navigator.clipboard?.writeText(newToken)}><Copy size={14} /></button></div>
          </div>
        )}
        {tokens.map((t) => (
          <div key={t.id} className="flex items-center gap-3 text-sm"><span className="flex-1 font-medium">{t.name}</span>
            <span className="text-faint">by {userMap.get(t.user_id)?.name} · {t.last_used_at ? `used ${relative(t.last_used_at, tz)}` : "never used"}</span>
            <button className="btn text-danger" onClick={() => confirm(`Revoke “${t.name}”?`) && run(() => revokeApiToken(t.id))}>Revoke</button></div>
        ))}
      </section>
    </div>
  );
}

function Network({ lan }: { lan: { url: string; qr: string }[] }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Anyone on the office network can open Folio at the address below. Scan the code on a phone to open it there (and use “Add to Home screen” to install it like an app).</p>
      <div className="flex flex-wrap gap-6">
        {lan.map((l) => (
          <div key={l.url} className="card flex flex-col items-center gap-2 p-4">
            <img src={l.qr} alt={l.url} width={180} height={180} className="rounded bg-white p-1" />
            <code className="text-sm">{l.url}</code>
          </div>
        ))}
      </div>
      <p className="text-xs text-faint">If others can't connect: allow inbound TCP port 3300 in Windows Firewall (Private networks), and reserve this PC's IP address on the office router so the link never changes. See README.md.</p>
    </div>
  );
}
