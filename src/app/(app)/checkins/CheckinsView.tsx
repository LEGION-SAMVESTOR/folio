"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Archive, Check, ChevronLeft, ChevronRight, Copy, History, Plus, Repeat, Trash2, TrendingUp, Zap } from "lucide-react";
import { Avatar, Modal, Popover, SelectList, cx, useAction, useToast } from "@/components/ui";
import { useSession } from "@/components/session";
import { ClientChip, TeamChip } from "@/components/worklog/chips";
import { SheetView } from "@/components/worklog/SheetView";
import { ReviewStrip, type ReviewConfig } from "@/components/worklog/Review";
import type { TaskWithMeta } from "@/lib/types";
import { addConversion, archiveNow, deleteConversion, deleteTemplate, runTemplatesNow, saveRemarks, saveTemplate } from "@/app/actions/checkins";
import { addDays, dateTime, dayLabel, relative } from "@/lib/time";
import type { ArchiveRow } from "@/lib/server/checkins";

export type ConversionTrend = { key: string; product: string; client_id: string | null; platform: string; points: { day: string; v: number }[] };
type Conv = { id: string; client_id: string | null; client_label: string; product: string; platform: string; old_pct: number | null; new_pct: number | null; created_by: string | null };
type Tpl = { id: string; team: string | null; client_id: string; title: string; kind: string; assignees: string; weekdays: string; active: number; last_day: string | null; created_by: string | null };

const FORMATS = [
  { id: "daily", label: "By client", hint: "In Progress tasks, plus Done / Preview Sent / Message Sent today, grouped ZW → KN → RW → AUJ → BM → others → Additional tasks" },
  { id: "person", label: "By person", hint: "Who is on what (Name: > task - CODE)" },
  { id: "weekly", label: "Weekly", hint: "Tasks started in the last 7 days: completed, then pending / paused, by client" },
  { id: "gd", label: "GD style", hint: "♦ Client : N images (task) — status" },
  { id: "sheet", label: "Sheet", hint: "The same columns as the Google Sheet. Click a cell to edit it." },
] as const;
const rememberTab = (id: string) => { document.cookie = `folio-checkin-tab=${id}; path=/; max-age=31536000; samesite=lax`; };

export function CheckinsView(p: {
  team: string; day: string; today: string; isMonday: boolean; tab: string;
  sheet: TaskWithMeta[] | null; showDone: boolean; review: ReviewConfig; people: { id: string; confirmedAt: number | null }[] | null;
  formats: Record<string, string>; versions: ArchiveRow[]; latest: ArchiveRow | null;
  history: { day: string; versions: number; preview: string; remarks: string }[];
  conversions: Conv[]; trends: ConversionTrend[]; templates: Tpl[]; teams: { id: string; name: string }[];
}) {
  const { tz, conversions } = useSession();
  const router = useRouter();
  const href = (o: { team?: string; day?: string; tab?: string }) => {
    const q = new URLSearchParams({ team: o.team ?? p.team, day: o.day ?? p.day, tab: o.tab ?? p.tab });
    if ((o.day ?? p.day) === p.today) q.delete("day");
    return `/checkins?${q}`;
  };
  const text = p.tab === "daily" && p.isMonday ? `${p.formats.daily}\n\n${p.formats.weekly}` : p.formats[p.tab] ?? p.formats.daily;

  return (
    <div className={cx("flex flex-col", p.sheet ? "gap-5" : "gap-6")}>
      {/* team + day */}
      <div className="flex flex-wrap items-center gap-3">
        {p.teams.length > 1 && <div className="flex rounded-[var(--radius)] bg-subtle p-0.5">
          {p.teams.map((t) => (
            <Link key={t.id} href={href({ team: t.id, tab: t.id === "GD" ? "gd" : "daily" })} title={t.name}
              className={cx("rounded-[var(--radius-sm)] px-4 py-1.5 text-sm font-semibold tracking-wide transition-colors duration-[var(--dur-fast)]",
                p.team === t.id ? "bg-[var(--bg-card)] text-fg shadow-[var(--shadow-sm)]" : "text-muted hover:text-fg")}>{t.id}</Link>
          ))}
        </div>}
        <div className="flex items-center gap-1">
          <Link className="icon-btn h-8 w-8" href={href({ day: addDays(p.day, -1) })} title="Previous day"><ChevronLeft size={16} /></Link>
          <input type="date" className="input h-8 w-auto" max={p.today} value={p.day} onChange={(e) => e.target.value && router.push(href({ day: e.target.value }))} />
          {p.day < p.today && <Link className="icon-btn h-8 w-8" href={href({ day: addDays(p.day, 1) })} title="Next day"><ChevronRight size={16} /></Link>}
          {p.day !== p.today && <Link className="btn h-8" href={href({ day: p.today })}>Today</Link>}
        </div>
        <span className="font-display text-[length:var(--text-lg)] text-muted">{dayLabel(p.day, tz)}{p.isMonday && <span className="ml-2 text-[var(--accent)]">· weekly check-in day</span>}</span>
      </div>

      {p.people && <ReviewStrip config={p.review} people={p.people} />}

      {p.sheet ? (
        <section className="min-w-0">
          <Tabs p={p} href={href} text={text} />
          <SheetView rows={p.sheet} team={p.team} showDone={p.showDone} onShowDone={(v) => router.push(href({}) + (v ? "&done=1" : ""))} />
        </section>
      ) : <>
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* generated text */}
        <section className="min-w-0">
          <Tabs p={p} href={href} text={text} />
          <div className="panel relative overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card shadow-[var(--shadow-sm)]">
            <div className="flex items-center gap-2 border-b border-line px-5 py-2 text-xs text-muted">
              {p.teams.length > 1 && <TeamChip team={p.team} />} <span className="min-w-0 truncate" title={FORMATS.find((f) => f.id === p.tab)?.hint}>{FORMATS.find((f) => f.id === p.tab)?.hint}</span>
              {p.tab === "daily" && p.isMonday && <span className="ml-auto text-[var(--accent)]">Weekly section included</span>}
            </div>
            <pre className="checkin-text max-h-[70vh] overflow-auto whitespace-pre-wrap px-5 py-4 font-[family-name:var(--font-body)] text-[14px] leading-[1.7]">{text}</pre>
          </div>
        </section>

        <ArchivePanel team={p.team} day={p.day} latest={p.latest} versions={p.versions} />
      </div>

      {conversions && <Conversions day={p.day} rows={p.conversions} trends={p.trends} templates={p.templates.filter((t) => t.kind === "conversion" && t.active)} />}
      <DailyTasks templates={p.templates} />
      <HistoryList team={p.team} history={p.history} current={p.day} href={href} />
      </>}
    </div>
  );
}

function Tabs({ p, href, text }: { p: { tab: string }; href: (o: { tab?: string }) => string; text: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1">
      <div className="seg max-w-full overflow-x-auto">{FORMATS.map((f) => (
        <Link key={f.id} href={href({ tab: f.id })} title={f.hint} onClick={() => rememberTab(f.id)}
          data-on={p.tab === f.id}>{f.label}</Link>
      ))}</div>
      <CopyButton text={text} className="ml-auto" label={p.tab === "sheet" ? "Copy check-in" : "Copy"} />
    </div>
  );
}

function CopyButton({ text, className, label = "Copy" }: { text: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  return (
    <button className={cx("btn btn-primary h-8", className)} onClick={async () => {
      try { await navigator.clipboard.writeText(text); } catch {
        const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      }
      setDone(true); toast("Copied — paste it into WhatsApp or email"); setTimeout(() => setDone(false), 1600);
    }}>{done ? <Check size={14} /> : <Copy size={14} />}{done ? "Copied" : label}</button>
  );
}

function ArchivePanel({ team, day, latest, versions }: { team: string; day: string; latest: ArchiveRow | null; versions: ArchiveRow[] }) {
  const { userMap, tz } = useSession();
  const { run, pending } = useAction();
  const [remarks, setRemarks] = useState(latest?.remarks ?? "");
  const [view, setView] = useState<ArchiveRow | null>(null);
  const dirty = remarks !== (latest?.remarks ?? "");
  return (
    <aside className="flex flex-col gap-4">
      <div className="panel rounded-[var(--radius-lg)] border border-line bg-card p-4 shadow-[var(--shadow-sm)]">
        <div className="mb-1 flex items-center gap-2 font-display text-[length:var(--text-lg)] font-semibold"><Archive size={16} className="text-muted" />Archive</div>
        <p className="mb-3 text-[13px] text-muted">
          {latest ? <>Saved as version {latest.version} · {relative(latest.created_at, tz)}{latest.source === "auto" ? " (automatic)" : latest.created_by ? ` by ${userMap.get(latest.created_by)?.name ?? "someone"}` : ""}.</>
            : "Not archived yet. It's archived automatically every evening from 7 PM; you can also do it now."}
        </p>
        <label className="mb-1 block text-xs font-medium text-muted">Remarks</label>
        <textarea className="input min-h-[84px] text-[13px]" placeholder="Anything to note for this day…" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        <div className="mt-3 flex gap-2">
          <button className="btn btn-outline h-8" disabled={pending} onClick={() => run(() => archiveNow(team, day, remarks))}><Archive size={14} />Archive now</button>
          {dirty && latest && <button className="btn btn-outline h-8" disabled={pending} onClick={() => run(() => saveRemarks(team, day, remarks))}>Save remarks</button>}
        </div>
      </div>
      {versions.length > 0 && (
        <div className="panel rounded-[var(--radius-lg)] border border-line bg-card p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><History size={14} className="text-muted" />Versions</div>
          <div className="flex flex-col">
            {versions.map((v) => (
              <button key={v.id} onClick={() => setView(v)} className="flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-[13px] hover:bg-hover">
                <span className="w-7 font-semibold tabular-nums text-muted">v{v.version}</span>
                <span className="flex-1 truncate">{dateTime(v.created_at, tz)}</span>
                <span className="text-xs text-faint">{v.source}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {view && (
        <Modal open onClose={() => setView(null)} title={`${team} check-in · ${day} · v${view.version}`} width={680}>
          <div className="p-5">
            <div className="mb-3 flex justify-end"><CopyButton text={view.text} /></div>
            <pre className="whitespace-pre-wrap rounded-[var(--radius)] bg-subtle p-4 text-[13px] leading-[1.7]">{view.text}</pre>
            {view.remarks && <div className="mt-3 text-sm"><b>Remarks:</b> {view.remarks}</div>}
          </div>
        </Modal>
      )}
    </aside>
  );
}

// ---------------- conversions ----------------

function Sparkline({ points }: { points: { day: string; v: number }[] }) {
  if (points.length < 2) return <span className="text-xs text-faint">—</span>;
  const w = 120, h = 30, vs = points.map((x) => x.v);
  const min = Math.min(...vs), max = Math.max(...vs), span = max - min || 1;
  const d = points.map((x, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * w).toFixed(1)},${(h - 3 - ((x.v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  const up = vs[vs.length - 1] >= vs[0];
  return (
    <svg width={w} height={h} className="overflow-visible">
      <path d={d} fill="none" stroke={up ? "var(--success)" : "var(--danger)"} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={w} cy={h - 3 - ((vs[vs.length - 1] - min) / span) * (h - 6)} r="2.5" fill={up ? "var(--success)" : "var(--danger)"} />
    </svg>
  );
}

function Conversions({ day, rows, trends, templates }: { day: string; rows: Conv[]; trends: ConversionTrend[]; templates: Tpl[] }) {
  const { orderedClients, userMap, me } = useSession();
  const { run, pending } = useAction();
  const [client, setClient] = useState<string>("");
  const [product, setProduct] = useState("");
  const [platform, setPlatform] = useState("Shopify");
  const [nw, setNw] = useState("");
  const [old, setOld] = useState("");
  const knownProducts = useMemo(() => [...new Set([...trends.map((t) => t.product), ...templates.map((t) => t.title.replace(/^[A-Z]+ - /, "").replace(/ daily conversion$/i, ""))])], [trends, templates]);
  const logged = new Set(rows.map((r) => r.product.toLowerCase()));
  const todo = templates.filter((t) => !logged.has(t.title.replace(/^[A-Z]+ - /, "").replace(/ daily conversion$/i, "").toLowerCase()));
  const c = orderedClients.find((x) => x.id === client);

  async function add() {
    const ok = await run(() => addConversion({ day, clientId: client || null, product, platform, newPct: nw, oldPct: old }));
    if (ok) { setNw(""); setOld(""); }
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="text-[length:var(--text-xl)] font-semibold">Conversion log</h2>
        <span className="text-sm text-muted">Daily conversion % per product and platform. Shown in the SD check-in under “Conversion”.</span>
      </div>
      {todo.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[13px]">
          <span className="text-muted">Still to log today:</span>
          {todo.map((t) => {
            const name = t.title.replace(/^[A-Z]+ - /, "").replace(/ daily conversion$/i, "");
            return <button key={t.id} className="chip cursor-pointer border border-dashed border-line-strong bg-transparent hover:bg-hover"
              onClick={() => { setClient(t.client_id); setProduct(name); }}>{name}</button>;
          })}
        </div>
      )}
      <div className="panel overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
        <div className="grid grid-cols-[96px_minmax(0,1fr)_110px_90px_90px_130px_32px] items-center gap-3 border-b border-line bg-subtle px-4 py-2 text-xs font-medium text-muted max-md:hidden">
          <span>Client</span><span>Product</span><span>Platform</span><span className="text-right">Today %</span><span className="text-right">Before %</span><span>30-day trend</span><span />
        </div>
        {rows.map((r) => {
          const tr = trends.find((t) => t.product === r.product && t.platform === r.platform && t.client_id === r.client_id);
          const delta = r.new_pct != null && r.old_pct != null ? r.new_pct - r.old_pct : null;
          return (
            <div key={r.id} className="grid grid-cols-[96px_minmax(0,1fr)_110px_90px_90px_130px_32px] items-center gap-3 border-b border-line px-4 py-2 text-sm last:border-b-0 max-md:grid-cols-2">
              <span className="font-semibold">{r.client_label || "—"}</span>
              <span className="truncate" title={r.created_by ? `Logged by ${userMap.get(r.created_by)?.name}` : ""}>{r.product}</span>
              <span className="text-muted">{r.platform}</span>
              <span className="text-right font-semibold tabular-nums">{r.new_pct ?? "–"}%{delta != null && <span className={cx("ml-1 text-xs", delta >= 0 ? "text-[var(--success)]" : "text-danger")}>{delta >= 0 ? "▲" : "▼"}</span>}</span>
              <span className="text-right tabular-nums text-muted">{r.old_pct ?? "–"}%</span>
              <span>{tr ? <Sparkline points={tr.points} /> : null}</span>
              {(r.created_by === me.id || me.is_admin) ? <button className="icon-btn" title="Remove" onClick={() => run(() => deleteConversion(r.id))}><Trash2 size={14} /></button> : <span />}
            </div>
          );
        })}
        <form className="grid grid-cols-[96px_minmax(0,1fr)_110px_90px_90px_130px_32px] items-center gap-3 px-4 py-2.5 max-md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Popover width={240} trigger={({ toggle }) => (
            <button type="button" onClick={toggle} className="btn btn-outline h-8 justify-start px-2">{c ? <span className="font-semibold">{c.code || c.name}</span> : <span className="text-faint">Client</span>}</button>
          )}>
            {(close) => <SelectList items={orderedClients.filter((x) => x.kind === "client").map((x) => ({ id: x.id, label: `${x.code ?? ""} ${x.name}`, x }))} value={client}
              render={(i) => <ClientChip name={(i as any).x.name} color={(i as any).x.color} code={(i as any).x.code} />} onPick={(id) => { setClient(id); close(); }} />}
          </Popover>
          <input className="input h-8" list="folio-products" placeholder="Product, e.g. Orange Kaftan" value={product} onChange={(e) => setProduct(e.target.value)} />
          <datalist id="folio-products">{knownProducts.map((x) => <option key={x} value={x} />)}</datalist>
          <select className="input h-8" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            <option>Shopify</option><option>Eraya</option><option>Other</option>
          </select>
          <input className="input h-8 text-right" inputMode="decimal" placeholder="today" value={nw} onChange={(e) => setNw(e.target.value)} />
          <input className="input h-8 text-right" inputMode="decimal" placeholder="before" value={old} onChange={(e) => setOld(e.target.value)} />
          <button className="btn btn-primary h-8" disabled={pending || !product.trim()}><Plus size={14} />Log</button>
          <span />
        </form>
      </div>
    </section>
  );
}

// ---------------- recurring daily tasks ----------------

const WEEK = [["1", "M"], ["2", "T"], ["3", "W"], ["4", "T"], ["5", "F"], ["6", "S"], ["7", "S"]];

function DailyTasks({ templates }: { templates: Tpl[] }) {
  const { orderedClients, clientMap, users, userMap, me, teamList, conversions } = useSession();
  const { run, pending } = useAction();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ team: teamList.some((t) => t.id === me.team) ? me.team! : teamList[0]?.id ?? "SD", clientId: "", title: "", kind: "task", assignees: [me.id] as string[], weekdays: "123456" });
  const canEdit = (t: Tpl) => t.created_by === me.id || !!me.is_admin;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline gap-3">
        <h2 className="flex items-center gap-2 text-[length:var(--text-xl)] font-semibold"><Repeat size={18} className="text-muted" />Daily tasks</h2>
        <span className="text-sm text-muted">Created automatically each morning on the days you pick. Conversion items just remind you to log the numbers.</span>
        <span className="ml-auto flex gap-2">
          <button className="btn h-8" onClick={async () => { const n = await run(() => runTemplatesNow()); if (typeof n === "number") alert(n ? `Created ${n} task(s) for today.` : "Today's daily tasks already exist."); }}><Zap size={14} />Create today's now</button>
          <button className="btn btn-outline h-8" onClick={() => setAdding((a) => !a)}><Plus size={14} />Add</button>
        </span>
      </div>
      <div className="panel overflow-hidden rounded-[var(--radius-lg)] border border-line bg-card">
        {templates.map((t) => {
          const cl = clientMap.get(t.client_id);
          const who: string[] = JSON.parse(t.assignees || "[]");
          return (
            <div key={t.id} className={cx("flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-sm last:border-b-0", !t.active && "opacity-50")}>
              <TeamChip team={t.team} />
              {cl && <ClientChip short name={cl.name} color={cl.color} code={cl.code} kind={cl.kind} />}
              <span className="min-w-0 flex-1 truncate font-medium">{t.title}{t.kind === "conversion" && <span className="ml-2 text-xs font-normal text-muted">conversion</span>}</span>
              <span className="flex gap-0.5">{WEEK.map(([d, l], i) => (
                <button key={i} disabled={!canEdit(t)} onClick={() => run(() => saveTemplate({ id: t.id, team: t.team, clientId: t.client_id, title: t.title, kind: t.kind, assignees: who,
                  weekdays: t.weekdays.includes(d) ? t.weekdays.replace(d, "") : t.weekdays + d, active: !!t.active }))}
                  className={cx("h-6 w-6 rounded-full text-[11px] font-semibold", t.weekdays.includes(d) ? "bg-accent-soft text-[var(--accent)]" : "text-faint hover:bg-hover")}>{l}</button>
              ))}</span>
              <span className="flex -space-x-1">{who.map((u) => <Avatar key={u} user={userMap.get(u)} size={20} ring />)}</span>
              <span className="w-24 text-right text-xs text-faint">{t.last_day ? `last ${t.last_day.slice(5)}` : "not yet run"}</span>
              {canEdit(t) && <>
                <button className="btn h-7 px-2 text-xs" onClick={() => run(() => saveTemplate({ id: t.id, team: t.team, clientId: t.client_id, title: t.title, kind: t.kind, assignees: who, weekdays: t.weekdays, active: !t.active }))}>{t.active ? "Pause" : "Resume"}</button>
                <button className="icon-btn" title="Remove" onClick={() => confirm("Remove this daily task? Tasks it already created stay.") && run(() => deleteTemplate(t.id))}><Trash2 size={14} /></button>
              </>}
            </div>
          );
        })}
        {!templates.length && !adding && <div className="px-4 py-6 text-center text-sm text-faint">No daily tasks yet.</div>}
        {adding && (
          <form className="flex flex-wrap items-center gap-2 bg-subtle px-4 py-3" onSubmit={async (e) => {
            e.preventDefault();
            const id = await run(() => saveTemplate({ team: f.team || null, clientId: f.clientId, title: f.title, kind: f.kind, assignees: f.assignees, weekdays: f.weekdays }));
            if (id) { setAdding(false); setF({ ...f, title: "" }); }
          }}>
            <select className="input h-8 w-auto" value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>
              {teamList.map((t) => <option key={t.id} value={t.id}>{t.id}</option>)}<option value="">No team</option>
            </select>
            <select className="input h-8 w-auto" value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}>
              <option value="">Client / workspace…</option>
              {orderedClients.map((c) => <option key={c.id} value={c.id}>{c.code ? `${c.code} · ` : ""}{c.name}</option>)}
            </select>
            <input className="input h-8 min-w-[220px] flex-1" placeholder="e.g. Split test sheet (Orange) 60/40" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <select className="input h-8 w-auto" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              <option value="task">Creates a task</option>{conversions && <option value="conversion">Conversion reminder</option>}
            </select>
            <Popover width={240} trigger={({ toggle }) => <button type="button" className="btn btn-outline h-8" onClick={toggle}>{f.assignees.length} assignee{f.assignees.length === 1 ? "" : "s"}</button>}>
              <SelectList multi items={users.filter((u) => u.active).map((u) => ({ id: u.id, label: u.name, u }))} value={f.assignees}
                render={(i) => <><Avatar user={(i as any).u} size={18} />{i.label}</>}
                onPick={(id) => setF((x) => ({ ...x, assignees: x.assignees.includes(id) ? x.assignees.filter((y) => y !== id) : [...x.assignees, id] }))} />
            </Popover>
            <button className="btn btn-primary h-8" disabled={pending || !f.title.trim() || !f.clientId}>Save</button>
          </form>
        )}
      </div>
    </section>
  );
}

function HistoryList({ team, history, current, href }: { team: string; history: { day: string; versions: number; preview: string; remarks: string }[]; current: string; href: (o: { day?: string }) => string }) {
  const { tz } = useSession();
  const [q, setQ] = useState("");
  const list = q ? history.filter((h) => (h.preview + " " + h.remarks).toLowerCase().includes(q.toLowerCase())) : history;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline gap-3">
        <h2 className="flex items-center gap-2 text-[length:var(--text-xl)] font-semibold"><TrendingUp size={18} className="text-muted" />{team} archive</h2>
        <span className="text-sm text-muted">Every archived day, newest first. Replaces the Master Sheet.</span>
        <input className="input ml-auto h-8 max-w-[240px]" placeholder="Search archived check-ins…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((h) => (
          <Link key={h.day} href={href({ day: h.day })}
            className={cx("panel group block rounded-[var(--radius-lg)] border bg-card p-4 transition-colors duration-[var(--dur-fast)] hover:border-line-strong", h.day === current ? "border-[var(--accent)]" : "border-line")}>
            <div className="mb-2 flex items-center gap-2 text-sm">
              <span className="font-semibold">{dayLabel(h.day, tz)}</span>
              <span className="ml-auto text-xs text-faint">{h.versions} version{h.versions === 1 ? "" : "s"}</span>
            </div>
            <pre className="line-clamp-6 whitespace-pre-wrap font-[family-name:var(--font-body)] text-[12.5px] leading-[1.55] text-muted">{h.preview}</pre>
            {h.remarks && <div className="mt-2 line-clamp-2 border-t border-line pt-2 text-xs"><b>Remarks:</b> {h.remarks}</div>}
          </Link>
        ))}
        {!list.length && <div className="col-span-full rounded-[var(--radius-lg)] border border-dashed border-line py-10 text-center text-sm text-faint">{q ? "Nothing matches." : "No archived check-ins yet."}</div>}
      </div>
    </section>
  );
}
