"use client";
import Link from "next/link";
import { changePassword, logout } from "../actions/auth";
import { AuthShell, PasswordField, useReady } from "../login/LoginClient";
import { useAction } from "@/components/ui";

export function PasswordClient({ loginId, forced }: { loginId: string; forced: boolean }) {
  const { run, pending } = useAction();
  const ready = useReady();
  return (
    <AuthShell title={forced ? "Choose your own password" : "Change password"} sub={forced ? "The admin gave you a temporary one. Replace it to continue." : <>Your ID is <b>{loginId}</b>. Your other devices will be signed out.</>}>
      <form method="post" className="card flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); run(() => changePassword(fd)); }}>
        <input className="hidden" name="username" autoComplete="username" value={loginId} readOnly />
        <PasswordField label={forced ? "Temporary password" : "Current password"} name="current" required autoFocus autoComplete="current-password" />
        <PasswordField label="New password" name="password" required autoComplete="new-password" hint="At least 8 characters." />
        <PasswordField label="New password again" name="again" required autoComplete="new-password" />
        <button className="btn btn-primary mt-1 h-11 w-full justify-center text-[15px]" disabled={!ready || pending}>Save password</button>
      </form>
      {forced ? <button className="btn mx-auto mt-4 flex h-10 text-muted" onClick={() => logout()}>Sign out</button>
        : <Link href="/" className="btn mx-auto mt-4 flex h-10 w-fit text-muted">Cancel</Link>}
    </AuthShell>
  );
}
