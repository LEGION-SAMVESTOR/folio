"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check } from "lucide-react";
import { Modal, useAction } from "@/components/ui";
import { createGroup, updateGroup } from "@/app/actions/kb";
import { PALETTE } from "@/lib/types";
import { fillOf } from "@/lib/appearance";

export type GroupDraft = { id?: string; kind: "notebook" | "topic"; name?: string; icon?: string | null; color?: string };

export function GroupDialog({ draft, onClose }: { draft: GroupDraft; onClose: () => void }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState(draft.name ?? "");
  const [icon, setIcon] = useState(draft.icon ?? "");
  const [color, setColor] = useState(draft.color ?? PALETTE[Math.floor(Math.random() * PALETTE.length)]);
  async function save() {
    if (draft.id) { if (await run(() => updateGroup(draft.id!, { name, icon: icon || null, color }))) onClose(); return; }
    const id = await run(() => createGroup(draft.kind, { name, icon: icon || null, color }));
    if (id) { onClose(); router.push(`/kb/group/${id}`); }
  }
  return (
    <Modal open onClose={onClose} width={420} title={`${draft.id ? "Edit" : "New"} ${draft.kind}`}>
      <form className="flex flex-col gap-4 p-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex gap-2">
          <label className="flex w-[64px] flex-col gap-1.5 text-sm"><span className="text-muted">Icon</span><input className="input h-9 text-center" value={icon} placeholder="🙂" maxLength={8} onChange={(e) => setIcon(e.target.value)} /></label>
          <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm"><span className="text-muted">Name</span><input autoFocus className="input h-9" value={name} maxLength={80} placeholder={draft.kind === "notebook" ? "Shopify guides" : "CRO"} onChange={(e) => setName(e.target.value)} /></label>
        </div>
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted">Colour</span>
          <div className="flex flex-wrap gap-1.5">
            {PALETTE.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === color} className="flex h-7 w-7 items-center justify-center rounded-full" style={fillOf(c)} onClick={() => setColor(c)}>{c === color && <Check size={14} />}</button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={pending || !name.trim()}>{draft.id ? "Save" : `Create ${draft.kind}`}</button>
        </div>
      </form>
    </Modal>
  );
}
