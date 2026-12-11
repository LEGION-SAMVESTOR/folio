"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { requestAccount, setupAdmin, signIn } from "../actions/auth";
import { useAction } from "@/components/ui";

/** False until the page's script is running. Until then the form stays off (and is POST), so a password can never end up in the address bar. */
export function useReady() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

export function AuthShell({ title, sub, children }: { title: string; sub: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-sidebar px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 text-center">
          <img src="/icon.svg" alt="" className="mx-auto mb-4 h-12 w-12" />
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-muted">{sub}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function TextField({ label, hint, ...p }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input {...p} className="input h-11 px-3 text-[16px]" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function PasswordField({ label, hint, ...p }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{label}</span>
        <span className="relative block">
          <input {...p} type={show ? "text" : "password"} className="input h-11 px-3 pr-11 text-[16px]" />
          <button type="button" className="icon-btn absolute right-1.5 top-1.5 h-8 w-8" title={show ? "Hide password" : "Show password"} aria-label={show ? "Hide password" : "Show password"}
            onClick={(e) => { e.preventDefault(); setShow((s) => !s); }}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </span>
      </label>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

const ID_HINT = "Letters and numbers, no spaces.";
const PW_HINT = "At least 8 characters.";

export function LoginClient({ setup, admin, allowSignup, next, workspace }: {
  setup: boolean; admin?: string; allowSignup: boolean; next?: string; workspace: string;
}) {
  const { run, pending } = useAction();
  const ready = useReady();
  const [mode, setMode] = useState<"setup" | "signin" | "signup" | "sent">(setup ? "setup" : "signin");
  // submitted by hand, so a wrong password doesn't clear what was typed
  const submit = (fn: (fd: FormData) => Promise<unknown>, then?: () => void) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if ((await run(() => fn(fd))) && then) then();
  };
  const go = "btn btn-primary mt-1 h-11 w-full justify-center text-[15px]";

  if (mode === "setup") return (
    <AuthShell title="Set up sign-in" sub={admin ? `Choose an ID and password for ${admin}, the admin.` : "Choose an ID and password for the admin."}>
      <form method="post" className="card flex flex-col gap-4 p-5" onSubmit={submit(setupAdmin)}>
        <TextField label="Setup code" name="code" required autoFocus autoComplete="off" placeholder="XXXX-XXXX" hint="Open setup-code.txt in Folio's data folder, on the computer running Folio." />
        {!admin && <TextField label="Your name" name="name" required maxLength={60} autoComplete="name" />}
        <TextField label="ID" name="login_id" required autoCapitalize="none" autoComplete="username" hint={ID_HINT} />
        <PasswordField label="Password" name="password" required autoComplete="new-password" hint={PW_HINT} />
        <PasswordField label="Password again" name="again" required autoComplete="new-password" />
        <button className={go} disabled={!ready || pending}>Set up and sign in</button>
      </form>
      <button className="btn mx-auto mt-4 flex h-10 text-muted" onClick={() => setMode("signin")}>Already have an ID? Sign in</button>
    </AuthShell>
  );

  if (mode === "sent") return (
    <AuthShell title="Request sent" sub="The admin has to accept your account before you can sign in.">
      <div className="card flex flex-col items-center gap-4 p-6 text-center">
        <CheckCircle2 size={36} className="text-[var(--success)]" />
        <p className="text-sm text-muted">Once it's accepted, sign in with the ID and password you just chose.</p>
        <button className="btn btn-outline h-10" onClick={() => setMode("signin")}>Back to sign in</button>
      </div>
    </AuthShell>
  );

  if (mode === "signup") return (
    <AuthShell title="Ask for an account" sub="The admin accepts it, then you can sign in.">
      <form method="post" key="signup" className="card flex flex-col gap-4 p-5" onSubmit={submit(requestAccount, () => setMode("sent"))}>
        <TextField label="Your full name" name="name" required autoFocus maxLength={60} autoComplete="name" />
        <TextField label="ID" name="login_id" required autoCapitalize="none" autoComplete="username" hint={ID_HINT} />
        <PasswordField label="Password" name="password" required autoComplete="new-password" hint={PW_HINT} />
        <PasswordField label="Password again" name="again" required autoComplete="new-password" />
        <button className={go} disabled={!ready || pending}>Send request</button>
      </form>
      <button className="btn mx-auto mt-4 flex h-10 text-muted" onClick={() => setMode("signin")}>Already have an ID? Sign in</button>
    </AuthShell>
  );

  return (
    <AuthShell title={`Sign in to ${workspace}`} sub="Use the ID and password for your account.">
      <form method="post" key="signin" className="card flex flex-col gap-4 p-5" onSubmit={submit(signIn)}>
        <input type="hidden" name="next" value={next ?? ""} />
        <TextField label="ID" name="login_id" required autoFocus autoCapitalize="none" autoComplete="username" />
        <PasswordField label="Password" name="password" required autoComplete="current-password" />
        <button className={go} disabled={!ready || pending}>{pending ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">Forgot your password? The admin can give you a new one.</p>
      {setup ? <button className="btn mx-auto mt-1 flex h-10 text-muted" onClick={() => setMode("setup")}>First time? Set up the admin</button>
        : allowSignup && <button className="btn mx-auto mt-1 flex h-10 text-muted" onClick={() => setMode("signup")}>New here? Ask for an account</button>}
    </AuthShell>
  );
}
