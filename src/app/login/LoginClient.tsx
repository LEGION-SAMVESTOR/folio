"use client";
import { useState } from "react";
import { loginAs, addSelf } from "../actions/auth";
import { Avatar, useAction } from "@/components/ui";
import type { User } from "@/lib/types";

export function LoginClient({ users, allowSignup, next, firstRun, workspace }: { users: User[]; allowSignup: boolean; next?: string; firstRun: boolean; workspace: string }) {
  const { run, pending } = useAction();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(firstRun);
  const list = users.filter((u) => u.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="flex min-h-full items-center justify-center bg-sidebar px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <img src="/icon.svg" alt="" className="mx-auto mb-4 h-12 w-12" />
          <h1 className="text-2xl font-bold">{firstRun ? "Set up Folio" : `Who's working in ${workspace}?`}</h1>
          <p className="mt-1 text-muted">{firstRun ? "Enter your name. You'll be the first admin." : "Pick your name to continue."}</p>
        </div>
        {!firstRun && (
          <div className="card p-2">
            {users.length > 8 && <input autoFocus className="input mb-2" placeholder="Find your name…" value={q} onChange={(e) => setQ(e.target.value)} />}
            <div className="max-h-[50vh] overflow-auto">
              {list.map((u) => (
                <button key={u.id} disabled={pending} onClick={() => run(() => loginAs(u.id, next))}
                  className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left hover:bg-hover">
                  <Avatar user={u} size={32} />
                  <span className="flex-1 font-medium">{u.name}</span>
                  {u.is_admin ? <span className="text-xs text-faint">Admin</span> : null}
                </button>
              ))}
              {!list.length && <div className="px-3 py-4 text-center text-sm text-muted">No one matches “{q}”.</div>}
            </div>
          </div>
        )}
        {allowSignup && (adding ? (
          <form className="card mt-4 flex gap-2 p-3" action={(fd) => run(() => addSelf(fd))}>
            <input name="name" autoFocus required maxLength={60} className="input h-9" placeholder="Your full name" />
            <button className="btn btn-primary h-9" disabled={pending}>Continue</button>
          </form>
        ) : (
          <button className="btn mx-auto mt-4 flex text-muted" onClick={() => setAdding(true)}>Not on the list? Add yourself</button>
        ))}
      </div>
    </div>
  );
}
