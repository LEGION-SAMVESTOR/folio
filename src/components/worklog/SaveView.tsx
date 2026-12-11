"use client";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { Popover, useAction } from "../ui";
import { saveView, updateView } from "@/app/actions/custom";
import { useSession } from "../session";

/** Keeps the list as it is now (filters, layout, grouping) in the sidebar. */
export function SaveView({ view, group }: { view: string; group: string }) {
  const { views } = useSession();
  const pathname = usePathname();
  const { run, pending } = useAction();
  const [name, setName] = useState("");
  const href = () => {
    const q = new URLSearchParams(location.search);
    q.set("view", view);
    if (view === "list") q.set("group", group); else q.delete("group");
    return `${pathname}?${q}`;
  };
  const here = views.filter((v) => v.href.split("?")[0] === pathname);
  return (
    <Popover align="end" width={280} trigger={({ toggle }) => <button className="btn btn-outline text-[13px]" onClick={toggle} aria-label="Save view" title="Keep these filters and this layout in the sidebar"><BookmarkPlus size={14} /><span className="@max-4xl:hidden">Save view</span></button>}>
      {(close) => (
        <div className="p-2">
          <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => saveView(name, href()), "Saved in the sidebar")) { setName(""); close(); } }}>
            <input className="input h-8" autoFocus maxLength={60} placeholder="Name, e.g. Razzai in Checking" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary h-8" disabled={!name.trim() || pending}>Save</button>
          </form>
          {here.length > 0 && <>
            <div className="mb-0.5 mt-2.5 px-1 text-xs text-muted">Or replace one you have</div>
            {here.map((v) => <button key={v.id} className="menu-item" onClick={async () => { if (await run(() => updateView(v.id, { href: href() }), `“${v.name}” updated`)) close(); }}>{v.name}</button>)}
          </>}
        </div>
      )}
    </Popover>
  );
}
