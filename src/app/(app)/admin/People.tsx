"use client";
import { useState } from "react";
import { Check, Copy, KeyRound, Plus, X } from "lucide-react";
import { Avatar, cx, Modal, Popover, useAction, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { acceptRequest, addUser, declineRequest, resetLogin, updateUser } from "@/app/actions/admin";
import { PALETTE, type User } from "@/lib/types";
import { relative } from "@/lib/time";
import type { AccountInfo, SignupRequest } from "@/lib/server/accounts";

type Creds = { name: string; loginId: string; password: string };
const suggestId = (name: string) => name.trim().toLowerCase().split(/\s+/)[0]?.replace(/[^a-z0-9._-]/g, "") ?? "";

export function People({ users, accounts, requests }: { users: User[]; accounts: AccountInfo[]; requests: SignupRequest[] }) {
  const { run, pending } = useAction();
  const { me, tz, teamCode, teamList } = useSession();
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [idTouched, setIdTouched] = useState(false);
  const [creds, setCreds] = useState<Creds | null>(null);
  const [reset, setReset] = useState<{ user: User; loginId: string; isNew: boolean } | null>(null);
  const byUser = new Map(accounts.map((a) => [a.user_id, a]));
  const id = idTouched ? loginId : suggestId(name);
  const noLogin = users.filter((u) => u.active && !byUser.get(u.id)?.has_password);

  return (
    <div className="flex flex-col gap-6">
      {requests.length > 0 && (
        <section className="card border-[var(--accent)] p-4">
          <h3 className="mb-3 text-[length:var(--text-lg)] font-semibold">Waiting for you to accept ({requests.length})</h3>
          <div className="flex flex-col divide-y divide-[var(--border)]">
            {requests.map((r) => <RequestRow key={r.id} r={r} teams={teamList} when={relative(r.created_at, tz)} />)}
          </div>
        </section>
      )}

      {noLogin.length > 0 && (
        <p className="rounded-[var(--radius)] bg-subtle px-4 py-3 text-sm">
          <b>{noLogin.map((u) => u.name).join(", ")}</b> can't sign in yet. Use “Set up login” next to each name to give them an ID and password.
        </p>
      )}

      <form className="card flex flex-wrap items-end gap-3 p-4" onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => addUser(name.trim(), id));
        if (r) { setCreds(r); setName(""); setLoginId(""); setIdTouched(false); }
      }}>
        <label className="min-w-[180px] flex-1 text-sm"><span className="mb-1 block text-xs font-medium text-muted">Full name</span>
          <input className="input h-9" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="min-w-[140px] flex-1 text-sm"><span className="mb-1 block text-xs font-medium text-muted">ID they sign in with</span>
          <input className="input h-9" autoCapitalize="none" value={id} onChange={(e) => { setIdTouched(true); setLoginId(e.target.value); }} /></label>
        <button className="btn btn-primary h-9" disabled={!name.trim() || !id.trim() || pending}><Plus size={14} />Add person</button>
      </form>

      <div className="card divide-y divide-[var(--border)]">
        {users.map((u) => {
          const a = byUser.get(u.id);
          return (
            <div key={u.id} className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3", !u.active && "text-muted [&_.rounded-full]:grayscale")}>
              <Popover width={148} trigger={({ toggle }) => <button className="rounded-full hover:ring-2 hover:ring-[var(--border-strong)]" title="Change colour" aria-label={`Change ${u.name}'s colour`} onClick={toggle}><Avatar user={u} size={34} /></button>}>
                {(close) => <div className="grid grid-cols-4 gap-2 p-1.5">{PALETTE.slice(0, 8).map((c) => <button key={c} aria-label={`Colour ${c}`} onClick={() => { close(); run(() => updateUser(u.id, { color: c })); }} className={cx("h-6 w-6 rounded-full", u.color === c && "ring-2 ring-[var(--fg)] ring-offset-2 ring-offset-[var(--bg-elevated)]")} style={{ background: c }} />)}</div>}
              </Popover>
              <div className="min-w-[150px] flex-1">
                <input className="w-full bg-transparent font-medium outline-none" aria-label="Name" defaultValue={u.name}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== u.name && run(() => updateUser(u.id, { name: e.target.value.trim() }), "Renamed")} />
                <div className="text-xs text-muted" suppressHydrationWarning>
                  {a?.has_password ? <>ID <b>{a.login_id}</b>{a.must_change ? " · temporary password" : ""}{a.last_login_at ? ` · signed in ${relative(a.last_login_at, tz)}` : " · never signed in"}</> : "No login yet"}
                </div>
              </div>
              <select className="input h-[30px] w-auto text-sm" aria-label="Team" value={u.team ?? ""} onChange={(e) => run(() => updateUser(u.id, { team: e.target.value || null }))} title="Team (used to pick their default check-in)">
                <option value="">No team</option>{teamList.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}{u.team && !teamList.some((t) => t.id === u.team) && <option value={u.team}>{teamCode(u.team)} (off)</option>}
              </select>
              <label className="flex items-center gap-1 text-sm text-muted"><input type="checkbox" checked={!!u.is_admin} onChange={(e) => run(() => updateUser(u.id, { is_admin: e.target.checked }))} />Admin</label>
              {u.id !== me.id && u.active ? (
                <button className="btn btn-outline text-sm" onClick={() => setReset({ user: u, loginId: a?.login_id ?? suggestId(u.name), isNew: !a?.has_password })}>
                  <KeyRound size={14} />{a?.has_password ? "Reset login" : "Set up login"}</button>
              ) : null}
              <button className="btn text-sm" disabled={u.id === me.id} onClick={() => run(() => updateUser(u.id, { active: !u.active }))}>{u.active ? "Deactivate" : "Reactivate"}</button>
            </div>
          );
        })}
      </div>
      <p className="text-xs text-faint">Deactivated people can't sign in and disappear from pickers; their history stays.</p>

      <Modal open={!!reset} onClose={() => setReset(null)} width={420} title={reset?.isNew ? `Set up login for ${reset.user.name}` : `Reset login for ${reset?.user.name}`}>
        {reset && (
          <form className="flex flex-col gap-4 p-5" onSubmit={async (e) => {
            e.preventDefault();
            const r = await run(() => resetLogin(reset.user.id, reset.loginId));
            if (r) { setReset(null); setCreds(r); }
          }}>
            <label className="text-sm"><span className="mb-1 block text-xs font-medium text-muted">ID they sign in with</span>
              <input className="input h-9" autoFocus autoCapitalize="none" value={reset.loginId} onChange={(e) => setReset({ ...reset, loginId: e.target.value })} /></label>
            <p className="text-sm text-muted">Folio makes a temporary password for you to pass on. They choose their own when they first sign in.{!reset.isNew && " Their old password stops working and they're signed out everywhere."}</p>
            <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setReset(null)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{reset.isNew ? "Set up login" : "Reset login"}</button></div>
          </form>
        )}
      </Modal>
      <CredsModal creds={creds} onClose={() => setCreds(null)} />
    </div>
  );
}

function RequestRow({ r, teams, when }: { r: SignupRequest; teams: { id: string; code: string }[]; when: string }) {
  const { run, pending } = useAction();
  const [team, setTeam] = useState(teams.length === 1 ? teams[0].id : "");
  return (
    <div className="flex flex-wrap items-center gap-3 py-2.5 first:pt-0 last:pb-0">
      <div className="min-w-[150px] flex-1"><div className="font-medium">{r.name}</div><div className="text-xs text-muted">ID <b>{r.login_id}</b> · asked {when}</div></div>
      <select className="input h-8 w-auto text-sm" aria-label="Team" value={team} onChange={(e) => setTeam(e.target.value)}><option value="">No team</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}</select>
      <button className="btn btn-primary h-8" disabled={pending} onClick={() => run(() => acceptRequest(r.id, team || null), `${r.name} can sign in now`)}><Check size={14} />Accept</button>
      <button className="btn btn-outline h-8" disabled={pending} onClick={() => confirm(`Decline ${r.name}'s request?`) && run(() => declineRequest(r.id), "Declined")}><X size={14} />Decline</button>
    </div>
  );
}

function CredsModal({ creds, onClose }: { creds: Creds | null; onClose: () => void }) {
  const toast = useToast();
  if (!creds) return null;
  const text = `Your Folio login\nID: ${creds.loginId}\nTemporary password: ${creds.password}\nYou'll choose your own password when you sign in.`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    toast("Copied");
  };
  return (
    <Modal open onClose={onClose} width={420} title={`Login for ${creds.name}`}>
      <div className="flex flex-col gap-4 p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-[var(--radius)] bg-subtle p-4">
          <dt className="text-muted">ID</dt><dd className="font-semibold">{creds.loginId}</dd>
          <dt className="text-muted">Temporary password</dt><dd className="font-mono font-semibold">{creds.password}</dd>
        </dl>
        <p className="text-sm text-muted">Pass these on now. The password isn't shown again, but you can always make a new one.</p>
        <div className="flex justify-end gap-2"><button className="btn btn-outline" onClick={copy}><Copy size={14} />Copy</button><button className="btn btn-primary" onClick={onClose}>Done</button></div>
      </div>
    </Modal>
  );
}
