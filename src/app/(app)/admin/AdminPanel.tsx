"use client";
import { useState } from "react";
import { Copy, DatabaseBackup, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Avatar, cx, useAction } from "@/components/ui";
import { useSession } from "@/components/session";
import {
  addAnnouncement, addUser, addWebhook, backupNow, createApiToken, removeWebhook, restoreFromBackup, revokeApiToken, saveSetting,
  setAnnouncementActive, updateUser,
} from "@/app/actions/admin";
import { PALETTE, type User } from "@/lib/types";
import { dateTime, relative } from "@/lib/time";
import type { BackupInfo } from "@/lib/backup";
import { WorkSetup, type WorkSetupProps } from "./WorkSetup";

const fmtBytes = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const TABS = ["People", "Work setup", "Workspace", "Announcements", "Backups", "Integrations", "Network"] as const;

export function AdminPanel(p: {
  work: WorkSetupProps;
  users: User[]; settings: { workspace_name: string; allow_self_signup: string };
  announcements: any[]; backups: BackupInfo[]; backupExtra: string; webhooks: any[]; tokens: any[];
  lan: { url: string; qr: string }[]; storage: { db: number; uploads: number }; stats: { k: string; n: number }[];
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("People");
  return (
    <>
      <nav className="mb-6 flex gap-5 border-b border-line">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={cx("border-b-2 px-1 pb-2 text-sm", tab === t ? "border-[var(--text)] font-medium" : "border-transparent text-muted hover:text-[var(--text)]")}>{t}</button>)}
      </nav>
      <div className="max-w-[900px]">
        {tab === "People" && <People users={p.users} />}
        {tab === "Work setup" && <WorkSetup {...p.work} />}
        {tab === "Workspace" && <Workspace settings={p.settings} storage={p.storage} stats={p.stats} />}
        {tab === "Announcements" && <AnnouncementsAdmin items={p.announcements} />}
        {tab === "Backups" && <Backups backups={p.backups} extra={p.backupExtra} />}
        {tab === "Integrations" && <Integrations webhooks={p.webhooks} tokens={p.tokens} />}
        {tab === "Network" && <Network lan={p.lan} />}
      </div>
    </>
  );
}

function People({ users }: { users: User[] }) {
  const { run } = useAction();
  const { me, teamList } = useSession();
  const [name, setName] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await run(() => addUser(name.trim()), "Person added")) !== undefined) setName(""); }}>
        <input className="input flex-1" placeholder="Full name of a new person" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" disabled={!name.trim()}><Plus size={14} />Add person</button>
      </form>
      <div className="card divide-y divide-[var(--border)]">
        {users.map((u) => (
          <div key={u.id} className={cx("flex flex-wrap items-center gap-3 px-4 py-2.5", !u.active && "opacity-50")}>
            <Avatar user={u} size={28} />
            <input className="min-w-[160px] flex-1 bg-transparent font-medium outline-none" defaultValue={u.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== u.name && run(() => updateUser(u.id, { name: e.target.value.trim() }), "Renamed")} />
            <div className="flex gap-1">
              {PALETTE.slice(0, 8).map((c) => <button key={c} onClick={() => run(() => updateUser(u.id, { color: c }))} className={cx("h-4 w-4 rounded-full", u.color === c && "ring-2 ring-offset-1 ring-[var(--accent)]")} style={{ background: c }} />)}
            </div>
            <select className="input h-7 w-auto py-0 text-sm" value={u.team ?? ""} onChange={(e) => run(() => updateUser(u.id, { team: e.target.value || null }))} title="Team (used to pick their default check-in)">
              <option value="">No team</option>{teamList.map((t) => <option key={t.id} value={t.id}>{t.id}</option>)}{u.team && !teamList.some((t) => t.id === u.team) && <option value={u.team}>{u.team} (off)</option>}
            </select>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={!!u.is_admin} onChange={(e) => run(() => updateUser(u.id, { is_admin: e.target.checked }))} />Admin</label>
            <button className="btn text-sm" disabled={u.id === me.id} onClick={() => run(() => updateUser(u.id, { active: !u.active }))}>{u.active ? "Deactivate" : "Reactivate"}</button>
          </div>
        ))}
      </div>
      <p className="text-xs text-faint">Deactivated people disappear from the login list and pickers; their history stays. Login is “pick your name” — fine on a trusted office network, but anyone on the network can choose any name.</p>
    </div>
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
        Let new people add themselves on the login screen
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
        <div key={a.id} className={cx("card flex items-start gap-3 px-4 py-3", !a.active && "opacity-50")}>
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
            <button className="icon-btn" onClick={() => run(() => removeWebhook(w.id))}><Trash2 size={14} /></button></div>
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
            <div className="mt-1 flex items-center gap-2"><code className="flex-1 break-all">{newToken}</code><button className="icon-btn" onClick={() => navigator.clipboard?.writeText(newToken)}><Copy size={14} /></button></div>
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
