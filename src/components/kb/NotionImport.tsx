"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CircleCheck, TriangleAlert, Upload } from "lucide-react";
import { useSession } from "@/components/session";
import { dayKey, shortDate } from "@/lib/time";
import { NOTE_STATUSES } from "@/lib/types";
import type { ImportSummary } from "@/lib/server/notionimport";
import type { Role } from "@/lib/notionzip";
import { NoteStatusDot } from "./KbView";

const ROLES: { id: Role; label: string }[] = [{ id: "notes", label: "Notes" }, { id: "notebooks", label: "Notebooks" }, { id: "topics", label: "Topics" }, { id: "skip", label: "Don't import" }];
const n = (count: number, one: string, many = one + "s") => `${count} ${count === 1 ? one : many}`;

export function NotionImport() {
  const { tz } = useSession();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportSummary | null>(null);
  const [done, setDone] = useState<ImportSummary | null>(null);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [busy, setBusy] = useState<"" | "reading" | "saving">("");
  const [err, setErr] = useState("");

  async function send(f: File, dry: boolean, map: Record<string, Role>) {
    setBusy(dry ? "reading" : "saving"); setErr("");
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("roles", JSON.stringify(map));
      const res = await fetch(`/api/import/notion${dry ? "?dry=1" : ""}`, { method: "POST", body: fd });
      if (!res.ok) throw new Error(await res.text());
      const s = (await res.json()) as ImportSummary;
      if (dry) setPreview(s); else { setDone(s); setPreview(null); router.refresh(); }
    } catch (e) { setErr((e as Error).message || "That didn't work"); } finally { setBusy(""); }
  }
  const pick = (f: File | undefined) => { if (!f) return; setFile(f); setPreview(null); setDone(null); setRoles({}); send(f, true, {}); };
  const trashed = preview?.notes.filter((x) => x.already === "trash").length ?? 0;
  const fresh = preview?.notes.filter((x) => !x.already) ?? [];

  if (done) {
    const added = done.notes.filter((x) => !x.already).length;
    return (
      <div className="panel flex flex-col items-start gap-3 rounded-[var(--radius-lg)] border border-line bg-card p-6">
        <div className="flex items-center gap-2 font-medium"><CircleCheck size={18} className="text-[var(--success)]" />{n(added, "note")} imported</div>
        <p className="text-sm text-muted">With {n(done.notebooks.length, "notebook")}, {n(done.topics.length, "topic")} and {n(done.files, "file")}. A backup was made just before.</p>
        <Link href="/kb" className="btn btn-primary">Open the Knowledge Base</Link>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>In Notion, open the Knowledge Base page and choose <b className="font-medium text-fg">••• → Export</b>.</li>
        <li>Pick <b className="font-medium text-fg">Markdown & CSV</b>, everything, and switch on <b className="font-medium text-fg">Include subpages</b>.</li>
        <li>Choose the downloaded zip here. You'll see what's in it before anything is saved, and Notion isn't changed.</li>
      </ol>
      <label className="flex cursor-pointer items-center justify-center gap-2.5 rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] px-6 py-8 text-sm hover:bg-hover focus-within:outline focus-within:outline-2 focus-within:outline-[var(--accent)]"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
        <Upload size={17} className="text-muted" />{busy === "reading" ? "Reading the export…" : file ? file.name : "Choose the Notion export, or drop it here"}
        <input type="file" accept=".zip" className="sr-only" disabled={!!busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {err && !preview && <p className="text-sm text-danger" role="alert">{err}</p>}

      {preview && (
        <>
          <section>
            <h2 className="section-title mb-2">Tables found</h2>
            <div className="panel rounded-[var(--radius-lg)] border border-line bg-card">
              {preview.dbs.map((d) => (
                <div key={d.key} className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm last:border-0">
                  <span className="min-w-0 flex-1 truncate" title={d.key}><b className="font-medium">{d.name}</b> <span className="text-muted">· {n(d.rows, "row")}</span></span>
                  <div className="seg max-sm:hidden">
                    {ROLES.map((r) => <button key={r.id} data-on={d.role === r.id} disabled={!!busy} onClick={() => { const map = { ...roles, [d.key]: r.id }; setRoles(map); send(file!, true, map); }}>{r.label}</button>)}
                  </div>
                  <span className="text-muted sm:hidden">{ROLES.find((r) => r.id === d.role)!.label}</span>
                </div>
              ))}
              {!preview.dbs.length && <div className="px-4 py-3 text-sm text-muted">No tables in this export.</div>}
            </div>
          </section>

          {preview.warnings.length + preview.merged.length + preview.skipped.length > 0 && (
            <section className="flex flex-col gap-1.5 text-sm">
              {preview.merged.length > 0 && <Note>Listed more than once in Notion, so joined into one: {preview.merged.join(", ")}.</Note>}
              {preview.skipped.length > 0 && <Note>Not part of the tables, so left out: {preview.skipped.slice(0, 6).join(", ")}{preview.skipped.length > 6 ? ` and ${preview.skipped.length - 6} more` : ""}.</Note>}
              {preview.warnings.map((w) => <Note key={w}>{w}</Note>)}
            </section>
          )}

          <section>
            <h2 className="section-title mb-2">{n(preview.notebooks.length, "notebook")}, {n(preview.topics.length, "topic")}</h2>
            <div className="flex flex-wrap gap-2">
              {[...preview.notebooks, ...preview.topics.map((t) => ({ ...t, name: `# ${t.name}` }))].map((g) => (
                <span key={g.name} className="kb-topic" style={{ cursor: "default" }}>{g.name}<span className="kb-count">{g.notes}</span>{g.exists && <span className="text-xs text-muted">already here</span>}</span>
              ))}
            </div>
          </section>

          <section>
            <h2 className="section-title mb-2">{n(preview.notes.length, "note")}</h2>
            <div className="panel max-h-[480px] overflow-auto rounded-[var(--radius-lg)] border border-line bg-card">
              {preview.notes.map((x, i) => (
                <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-2 text-sm last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className={x.already ? "truncate text-muted" : "truncate font-medium"}>{x.title}</div>
                    <div className="truncate text-xs text-muted">
                      {[x.notebook ?? "No notebook", ...x.topics.map((t) => `#${t}`), x.pictures && n(x.pictures, "picture"), x.subpages && n(x.subpages, "sub-page"), x.created && shortDate(dayKey(x.created, tz)), x.archived && "archived"].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  {x.already ? <span className="text-xs text-muted">{x.already === "trash" ? "In the Trash" : "Already imported"}</span> : <span title={x.toInbox ? "It has no notebook, so it goes to the Inbox" : undefined}><NoteStatusDot status={NOTE_STATUSES.find((s) => s.id === x.status)!.id} /></span>}
                </div>
              ))}
            </div>
          </section>

          <div className="flex items-center gap-3">
            <button className="btn btn-primary" disabled={!!busy || !fresh.length} onClick={() => file && send(file, false, roles)}>{busy === "saving" ? "Importing…" : `Import ${n(fresh.length, "note")}`}</button>
            {err ? <span className="text-sm text-danger" role="alert">{err}</span> : <span className="text-sm text-muted">{fresh.length ? "Folio makes a backup first." : trashed ? <>{n(trashed, "note")} from this export {trashed === 1 ? "is" : "are"} in the <Link href="/trash" className="underline">Trash</Link>. Restore {trashed === 1 ? "it" : "them"} there.</> : "Everything in this export is already here."}</span>}
          </div>
        </>
      )}
    </div>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="flex items-start gap-2"><TriangleAlert size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" /><span>{children}</span></p>;
