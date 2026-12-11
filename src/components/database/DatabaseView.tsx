"use client";
import { readableOn } from "@/lib/appearance";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  ArrowDownUp, BarChart3, Calendar, ChevronLeft, ChevronRight, Columns3, Copy, Download, Eye, EyeOff, FileText, Filter, GanttChart,
  Image as ImageIcon, LayoutGrid, List, MoreHorizontal, Plus, Search, Settings2, Table2, Trash2, Upload, X,
} from "lucide-react";
import { cx, MenuItem, Modal, Popover, useAction } from "../ui";
import { useSession } from "../session";
import {
  addProperty, addRow, addView, deleteProperty, deleteRows, deleteView, duplicateRow, importCsv, listDatabases, moveProperty,
  setCell, updateProperty, updateRowTitle, updateView,
} from "@/app/actions/database";
import {
  applyView, cellText, defaultsForNewRow, FILTER_OPS, filterKind, groupRows, OPTION_COLOR_NAMES, OPTION_COLORS, PROP_TYPES,
  type DatabaseData, type DbRow, type FilterRule, type Property, type PropType, type View, type ViewConfig, type ViewType,
} from "@/lib/dbtypes";
import { CellDisplay, CellEditor, OptionPill, StatusPill } from "./Cells";
import { addDays, addMonths, dayKey, monthDays, monthLabel, todayKey, weekday } from "@/lib/time";
import { FORMULA_FUNCTIONS } from "@/lib/formula";

const VIEW_ICONS: Record<ViewType, React.ReactNode> = {
  table: <Table2 size={14} />, board: <Columns3 size={14} />, list: <List size={14} />, gallery: <LayoutGrid size={14} />,
  calendar: <Calendar size={14} />, timeline: <GanttChart size={14} />, chart: <BarChart3 size={14} />,
};

const TITLE: Property = { id: "__title", name: "Name", type: "title", config: {}, position: -1 };

export function DatabaseView({ data }: { data: DatabaseData }) {
  const { me, users, userMap, tz } = useSession();
  const { run } = useAction();
  const router = useRouter();
  const [viewId, setViewId] = useState(data.views[0]?.id);
  const view = data.views.find((v) => v.id === viewId) ?? data.views[0];
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const cfg = view?.config ?? {};
  const props = data.properties;
  const rows = useMemo(
    () => applyView(data.rows, props, cfg, { me: me.id, today: todayKey(tz), users: userMap, search }),
    [data.rows, props, cfg, me.id, tz, userMap, search],
  );
  const save = (c: ViewConfig) => view && run(() => updateView(view.id, { config: c }));
  const visible = props.filter((p) => !(cfg.hidden ?? []).includes(p.id));

  async function newRow(group?: { prop: string; key: string }, extra?: Record<string, any>, open = true) {
    const id = await run(() => addRow(data.id, "", { ...defaultsForNewRow(cfg, props, group, me.id), ...extra }));
    if (id && open) router.push(`/p/${id}`);
    return id;
  }

  if (!view) return null;
  return (
    <div className="flex flex-col">
      {/* view tabs + toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-line pb-1">
        {data.views.map((v) => (
          <ViewTab key={v.id} v={v} active={v.id === view.id} onClick={() => setViewId(v.id)} canEdit={data.canEdit} onDeleted={() => setViewId(data.views[0]?.id)} />
        ))}
        {data.canEdit && (
          <Popover trigger={({ toggle }) => <button className="icon-btn" title="Add view" onClick={toggle}><Plus size={15} /></button>}>
            {(close) => (Object.keys(VIEW_ICONS) as ViewType[]).map((t) => (
              <MenuItem key={t} icon={VIEW_ICONS[t]} onClick={async () => { close(); const id = await run(() => addView(data.id, t)); if (id) setViewId(id); }}>
                <span className="capitalize">{t}</span>
              </MenuItem>
            ))}
          </Popover>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <FilterMenu props={props} cfg={cfg} save={save} disabled={!data.canEdit} />
          <SortMenu props={props} cfg={cfg} save={save} disabled={!data.canEdit} />
          {searching ? (
            <input autoFocus className="input h-7 w-40" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => !search && setSearching(false)} />
          ) : <button className="icon-btn h-7 w-7" title="Search" onClick={() => setSearching(true)}><Search size={15} /></button>}
          <SettingsMenu data={data} view={view} save={save} />
          {data.canEdit && <button className="btn btn-primary ml-1 h-7" onClick={() => newRow()}>New</button>}
        </div>
      </div>
      {(cfg.filters?.length || cfg.sorts?.length) ? (
        <div className="flex flex-wrap items-center gap-1 border-b border-line py-1.5 text-xs">
          {cfg.sorts?.map((s) => {
            const p = props.find((x) => x.id === s.prop);
            return p ? <span key={s.prop} className="chip border border-line"><ArrowDownUp size={11} />{p.name} {s.dir === "asc" ? "↑" : "↓"}</span> : null;
          })}
          {cfg.filters?.map((f) => {
            const p = props.find((x) => x.id === f.prop);
            if (!p) return null;
            const op = FILTER_OPS[filterKind(p.type)].find((o) => o.id === f.op);
            const val = p.config.options?.find((o) => o.id === f.value)?.name ?? userMap.get(f.value)?.name ?? f.value;
            return <span key={f.id} className="chip border border-[rgba(35,131,226,0.4)] text-accent"><Filter size={11} />{p.name} {op?.label} {op?.needsValue ? String(val ?? "") : ""}</span>;
          })}
          {cfg.filters && cfg.filters.length > 1 && <span className="text-faint">({cfg.filterMode === "or" ? "any" : "all"})</span>}
        </div>
      ) : null}

      <div className="mt-1">
        {view.type === "table" && <TableView data={data} view={view} rows={rows} visible={visible} newRow={newRow} />}
        {view.type === "board" && <BoardView data={data} view={view} rows={rows} visible={visible} newRow={newRow} />}
        {view.type === "list" && <ListView data={data} rows={rows} visible={visible} newRow={newRow} />}
        {view.type === "gallery" && <GalleryView data={data} rows={rows} visible={visible} newRow={newRow} />}
        {view.type === "calendar" && <CalendarView data={data} view={view} rows={rows} newRow={newRow} />}
        {view.type === "timeline" && <TimelineView data={data} view={view} rows={rows} />}
        {view.type === "chart" && <ChartView data={data} view={view} rows={rows} users={users} />}
      </div>
      <div className="mt-1 text-xs text-faint">{rows.length} {rows.length === 1 ? "row" : "rows"}{rows.length !== data.rows.length ? ` of ${data.rows.length}` : ""}</div>
    </div>
  );
}

function ViewTab({ v, active, onClick, canEdit, onDeleted }: { v: View; active: boolean; onClick: () => void; canEdit: boolean; onDeleted: () => void }) {
  const { run } = useAction();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(v.name);
  if (renaming) {
    return <input autoFocus className="input h-7 w-32" value={name} onChange={(e) => setName(e.target.value)}
      onBlur={() => { setRenaming(false); if (name.trim() && name !== v.name) run(() => updateView(v.id, { name })); }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
  }
  return (
    <span className={cx("group/tab flex items-center rounded-md", active && "bg-active")}>
      <button className={cx("btn h-7 pr-1", active ? "font-medium" : "text-muted")} onClick={onClick}>{VIEW_ICONS[v.type]}{v.name}</button>
      {active && canEdit && (
        <Popover trigger={({ toggle }) => <button title="More options" className="icon-btn opacity-60 hover:opacity-100" onClick={toggle}><MoreHorizontal size={13} /></button>}>
          {(close) => (
            <>
              <MenuItem onClick={() => { close(); setRenaming(true); }}>Rename</MenuItem>
              <div className="px-2 pt-1 text-xs text-faint">Layout</div>
              {(Object.keys(VIEW_ICONS) as ViewType[]).map((t) => (
                <MenuItem key={t} icon={VIEW_ICONS[t]} active={t === v.type} onClick={() => { close(); run(() => updateView(v.id, { type: t })); }}><span className="capitalize">{t}</span></MenuItem>
              ))}
              <div className="my-1 border-t border-line" />
              <MenuItem icon={<Trash2 size={14} />} danger onClick={async () => { close(); await run(() => deleteView(v.id)); onDeleted(); }}>Delete view</MenuItem>
            </>
          )}
        </Popover>
      )}
    </span>
  );
}

// ---------------- toolbar menus ----------------

function FilterMenu({ props, cfg, save, disabled }: { props: Property[]; cfg: ViewConfig; save: (c: ViewConfig) => void; disabled?: boolean }) {
  const { users } = useSession();
  const filters = cfg.filters ?? [];
  const set = (f: FilterRule[]) => save({ filters: f });
  return (
    <Popover width={460} disabled={disabled} trigger={({ toggle }) => (
      <button className={cx("btn h-7", filters.length ? "text-accent" : "text-muted")} onClick={toggle}><Filter size={14} />Filter{filters.length ? ` ${filters.length}` : ""}</button>
    )}>
      <div className="flex flex-col gap-1.5 p-1">
        {filters.length > 1 && (
          <div className="flex items-center gap-1 text-xs text-muted">Show rows matching
            <select className="input h-6 w-auto py-0" value={cfg.filterMode ?? "and"} onChange={(e) => save({ filterMode: e.target.value as "and" | "or" })}>
              <option value="and">all filters</option><option value="or">any filter</option>
            </select>
          </div>
        )}
        {filters.map((f, i) => {
          const p = props.find((x) => x.id === f.prop) ?? props[0];
          const kind = p ? filterKind(p.type) : "text";
          const ops = FILTER_OPS[kind];
          const op = ops.find((o) => o.id === f.op) ?? ops[0];
          const upd = (patch: Partial<FilterRule>) => set(filters.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={f.id} className="flex items-center gap-1">
              <select className="input h-7 w-[130px]" value={f.prop} onChange={(e) => upd({ prop: e.target.value, op: FILTER_OPS[filterKind(props.find((x) => x.id === e.target.value)!.type)][0].id, value: undefined })}>
                {props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select className="input h-7 w-[130px]" value={op.id} onChange={(e) => upd({ op: e.target.value })}>
                {ops.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {op.needsValue && (kind === "option" || kind === "multi" ? (
                <select className="input h-7 flex-1" value={f.value ?? ""} onChange={(e) => upd({ value: e.target.value })}>
                  <option value="">Choose…</option>
                  {p.config.options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              ) : kind === "person" ? (
                <select className="input h-7 flex-1" value={f.value ?? ""} onChange={(e) => upd({ value: e.target.value })}>
                  <option value="">Choose…</option>
                  {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              ) : (
                <input className="input h-7 flex-1" type={kind === "date" ? "date" : kind === "number" ? "number" : "text"} value={f.value ?? ""} onChange={(e) => upd({ value: e.target.value })} />
              ))}
              {!op.needsValue && <span className="flex-1" />}
              <button title="Remove" className="icon-btn" onClick={() => set(filters.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
          );
        })}
        <button className="btn justify-start text-muted" onClick={() => props[0] && set([...filters, { id: Math.random().toString(36).slice(2), prop: props[0].id, op: FILTER_OPS[filterKind(props[0].type)][0].id }])}>
          <Plus size={14} />Add filter
        </button>
      </div>
    </Popover>
  );
}

function SortMenu({ props, cfg, save, disabled }: { props: Property[]; cfg: ViewConfig; save: (c: ViewConfig) => void; disabled?: boolean }) {
  const sorts = cfg.sorts ?? [];
  const all = [TITLE, ...props];
  return (
    <Popover width={340} disabled={disabled} trigger={({ toggle }) => (
      <button className={cx("btn h-7", sorts.length ? "text-accent" : "text-muted")} onClick={toggle}><ArrowDownUp size={14} />Sort</button>
    )}>
      <div className="flex flex-col gap-1.5 p-1">
        {sorts.map((s, i) => (
          <div key={i} className="flex items-center gap-1">
            <select className="input h-7 flex-1" value={s.prop} onChange={(e) => save({ sorts: sorts.map((x, j) => (j === i ? { ...x, prop: e.target.value } : x)) })}>
              {props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="input h-7 w-[120px]" value={s.dir} onChange={(e) => save({ sorts: sorts.map((x, j) => (j === i ? { ...x, dir: e.target.value as "asc" | "desc" } : x)) })}>
              <option value="asc">Ascending</option><option value="desc">Descending</option>
            </select>
            <button title="Remove" className="icon-btn" onClick={() => save({ sorts: sorts.filter((_, j) => j !== i) })}><X size={14} /></button>
          </div>
        ))}
        <button className="btn justify-start text-muted" onClick={() => props[0] && save({ sorts: [...sorts, { prop: props[0].id, dir: "asc" }] })}><Plus size={14} />Add sort</button>
        {!props.length && <div className="text-xs text-faint">Add a property to sort by.</div>}
        {void all}
      </div>
    </Popover>
  );
}

function SettingsMenu({ data, view, save }: { data: DatabaseData; view: View; save: (c: ViewConfig) => void }) {
  const { run } = useAction();
  const { userMap } = useSession();
  const [importing, setImporting] = useState(false);
  const cfg = view.config;
  const groupable = data.properties.filter((p) => ["select", "status", "multi_select", "person", "checkbox"].includes(p.type));
  const dateProps = data.properties.filter((p) => ["date", "created_time", "edited_time"].includes(p.type));
  function exportCsv() {
    const cols = [TITLE, ...data.properties];
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [cols.map((c) => esc(c.name)).join(",")];
    for (const r of data.rows) lines.push(cols.map((c) => esc(c.id === "__title" ? r.title : cellText(r, c, data.properties, userMap))).join(","));
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${data.title || "database"}.csv`;
    a.click();
  }
  return (
    <>
      <Popover width={280} align="end" trigger={({ toggle }) => <button className="icon-btn h-7 w-7" title="View settings" onClick={toggle}><Settings2 size={15} /></button>}>
        {(close) => (
          <div className="flex flex-col gap-1 p-1">
            <div className="px-1 text-xs font-medium text-faint">Properties shown</div>
            {data.properties.map((p) => {
              const hidden = (cfg.hidden ?? []).includes(p.id);
              return (
                <button key={p.id} disabled={!data.canEdit} className="menu-item" onClick={() => save({ hidden: hidden ? (cfg.hidden ?? []).filter((x) => x !== p.id) : [...(cfg.hidden ?? []), p.id] })}>
                  <span className="flex-1 truncate">{p.name}</span>{hidden ? <EyeOff size={14} className="text-faint" /> : <Eye size={14} />}
                </button>
              );
            })}
            {(view.type === "board" || view.type === "table" || view.type === "list" || view.type === "chart") && (
              <label className="mt-1 flex items-center justify-between gap-2 px-1 text-sm">
                {view.type === "chart" ? "Chart by" : "Group by"}
                <select disabled={!data.canEdit} className="input h-7 w-[140px]" value={cfg.groupBy ?? ""} onChange={(e) => save({ groupBy: e.target.value || null })}>
                  {view.type !== "board" && <option value="">None</option>}
                  {groupable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            {view.type === "chart" && (
              <label className="flex items-center justify-between gap-2 px-1 text-sm">Chart type
                <select disabled={!data.canEdit} className="input h-7 w-[140px]" value={cfg.chartType ?? "bar"} onChange={(e) => save({ chartType: e.target.value as "bar" | "donut" })}>
                  <option value="bar">Bar</option><option value="donut">Donut</option>
                </select>
              </label>
            )}
            {(view.type === "calendar" || view.type === "timeline") && (
              <label className="mt-1 flex items-center justify-between gap-2 px-1 text-sm">Date property
                <select disabled={!data.canEdit} className="input h-7 w-[140px]" value={cfg.dateProp ?? ""} onChange={(e) => save({ dateProp: e.target.value || null })}>
                  <option value="">Choose…</option>
                  {dateProps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <div className="my-1 border-t border-line" />
            <MenuItem icon={<Download size={14} />} onClick={() => { close(); exportCsv(); }}>Export CSV</MenuItem>
            {data.canEdit && <MenuItem icon={<Upload size={14} />} onClick={() => { close(); setImporting(true); }}>Import CSV…</MenuItem>}
          </div>
        )}
      </Popover>
      <Modal open={importing} onClose={() => setImporting(false)} title="Import CSV" width={480}>
        <div className="flex flex-col gap-3 p-5 text-sm">
          <p className="text-muted">The first column becomes the row name. Other columns are matched to properties by name; new columns become text properties.</p>
          <input type="file" accept=".csv,text/csv" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const n = await run(() => importCsv(data.id, f.text() as unknown as string).catch(async () => importCsv(data.id, await f.text())), "Imported");
            if (n !== undefined) setImporting(false);
          }} />
        </div>
      </Modal>
    </>
  );
}

// ---------------- property header ----------------

function PropertyHeader({ prop, data, width }: { prop: Property; data: DatabaseData; width?: number }) {
  const { run } = useAction();
  const [name, setName] = useState(prop.name);
  const [formula, setFormula] = useState(prop.config.expression ?? "");
  const [dbs, setDbs] = useState<{ id: string; title: string }[] | null>(null);
  return (
    <Popover block width={300} disabled={!data.canEdit} trigger={({ toggle }) => (
      <button onClick={toggle} draggable={data.canEdit}
        onDragStart={(e) => e.dataTransfer.setData("text/prop", prop.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { const id = e.dataTransfer.getData("text/prop"); if (id && id !== prop.id) run(() => moveProperty(id, prop.id)); }}
        className="flex h-[33px] w-full items-center gap-1.5 truncate px-2 text-left text-[13px] text-muted hover:bg-hover" style={{ width }}>
        <PropIcon type={prop.type} />{prop.name}
      </button>
    )}>
      {(close) => (
        <div className="flex flex-col gap-1 p-1">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== prop.name && run(() => updateProperty(prop.id, { name }))}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
          <label className="flex items-center justify-between px-1 text-sm text-muted">Type
            <select className="input h-7 w-[150px]" value={prop.type} onChange={(e) => run(() => updateProperty(prop.id, { type: e.target.value as PropType }))}>
              {PROP_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
          {prop.type === "number" && (
            <label className="flex items-center justify-between px-1 text-sm text-muted">Format
              <select className="input h-7 w-[150px]" value={prop.config.format ?? "number"} onChange={(e) => run(() => updateProperty(prop.id, { config: { format: e.target.value as any } }))}>
                <option value="number">Number</option><option value="comma">1,00,000</option><option value="percent">Percent</option><option value="inr">Rupee ₹</option><option value="usd">Dollar $</option>
              </select>
            </label>
          )}
          {prop.type === "unique_id" && (
            <label className="flex items-center justify-between px-1 text-sm text-muted">Prefix
              <input className="input h-7 w-[150px]" defaultValue={prop.config.prefix ?? ""} onBlur={(e) => run(() => updateProperty(prop.id, { config: { prefix: e.target.value.trim().toUpperCase() } }))} />
            </label>
          )}
          {prop.type === "relation" && (
            <label className="flex items-center justify-between px-1 text-sm text-muted">Related to
              <select className="input h-7 w-[150px]" value={prop.config.relationDb ?? ""} onFocus={() => !dbs && listDatabases().then(setDbs)}
                onChange={(e) => run(() => updateProperty(prop.id, { config: { relationDb: e.target.value } }))}>
                <option value="">Choose database…</option>
                {(dbs ?? []).map((d) => <option key={d.id} value={d.id}>{d.title || "Untitled"}</option>)}
                {!dbs && prop.config.relationDb && <option value={prop.config.relationDb}>(current)</option>}
              </select>
            </label>
          )}
          {prop.type === "formula" && (
            <div className="flex flex-col gap-1 px-1">
              <textarea className="input font-mono text-xs" rows={3} placeholder='e.g. prop("Price") * prop("Qty")' value={formula} onChange={(e) => setFormula(e.target.value)} />
              <button className="btn btn-primary h-7 self-end" onClick={() => run(() => updateProperty(prop.id, { config: { expression: formula } }), "Formula saved")}>Save formula</button>
              <div className="text-[11px] leading-snug text-faint">Functions: {FORMULA_FUNCTIONS.join(", ")}</div>
            </div>
          )}
          {(prop.type === "select" || prop.type === "multi_select" || prop.type === "status") && <OptionsEditor prop={prop} />}
          <div className="my-1 border-t border-line" />
          <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); if (confirm(`Delete property “${prop.name}” and its values?`)) run(() => deleteProperty(prop.id)); }}>Delete property</MenuItem>
        </div>
      )}
    </Popover>
  );
}

function OptionsEditor({ prop }: { prop: Property }) {
  const { run } = useAction();
  const opts = prop.config.options ?? [];
  const saveOpts = (o: typeof opts) => run(() => updateProperty(prop.id, { config: { options: o } }));
  return (
    <div className="flex flex-col gap-0.5 px-1">
      <div className="text-xs text-faint">Options</div>
      {opts.map((o, i) => (
        <div key={o.id} className="flex items-center gap-1">
          <input className="input h-7 flex-1" defaultValue={o.name} onBlur={(e) => e.target.value.trim() && e.target.value !== o.name && saveOpts(opts.map((x, j) => (j === i ? { ...x, name: e.target.value.trim() } : x)))} />
          <select className="input h-7 w-[84px]" value={o.color} onChange={(e) => saveOpts(opts.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} style={{ background: OPTION_COLORS[o.color]?.bg }}>
            {OPTION_COLOR_NAMES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {prop.type === "status" && (
            <select className="input h-7 w-[90px]" value={o.group ?? "todo"} onChange={(e) => saveOpts(opts.map((x, j) => (j === i ? { ...x, group: e.target.value as any } : x)))}>
              <option value="todo">To-do</option><option value="in_progress">Doing</option><option value="complete">Done</option>
            </select>
          )}
          <button title="Remove" className="icon-btn" onClick={() => saveOpts(opts.filter((_, j) => j !== i))}><X size={13} /></button>
        </div>
      ))}
      <button className="btn h-7 justify-start text-muted" onClick={() => saveOpts([...opts, { id: Math.random().toString(36).slice(2, 12), name: `Option ${opts.length + 1}`, color: "default", ...(prop.type === "status" ? { group: "todo" as const } : {}) }])}>
        <Plus size={13} />Add option
      </button>
    </div>
  );
}

export function PropIcon({ type }: { type: PropType }) {
  const m: Partial<Record<PropType, string>> = {
    title: "Aa", text: "≡", number: "#", select: "▾", multi_select: "☰", status: "◐", date: "📅", person: "👤", checkbox: "☑", url: "🔗", email: "@",
    phone: "☎", formula: "Σ", relation: "↗", created_time: "🕒", edited_time: "🕒", created_by: "👤", edited_by: "👤", unique_id: "№", files: "📎",
  };
  return <span className="w-4 shrink-0 text-center text-[11px]">{m[type] ?? "•"}</span>;
}

function AddPropertyButton({ data }: { data: DatabaseData }) {
  const { run } = useAction();
  if (!data.canEdit) return null;
  return (
    <Popover width={220} trigger={({ toggle }) => <button className="flex h-[33px] w-9 items-center justify-center text-faint hover:bg-hover" onClick={toggle} title="Add property"><Plus size={15} /></button>}>
      {(close) => PROP_TYPES.map((t) => (
        <MenuItem key={t.id} icon={<PropIcon type={t.id} />} onClick={() => { close(); run(() => addProperty(data.id, t.id)); }}>{t.label}</MenuItem>
      ))}
    </Popover>
  );
}

// ---------------- rows ----------------

function RowTitle({ row, canEdit, autoEdit }: { row: DbRow; canEdit: boolean; autoEdit?: boolean }) {
  const { run } = useAction();
  const [editing, setEditing] = useState(!!autoEdit);
  const [v, setV] = useState(row.title);
  if (editing && canEdit) {
    return <input autoFocus className="h-[32px] w-full bg-transparent px-2 font-medium outline-none ring-2 ring-[var(--accent)]" value={v} onChange={(e) => setV(e.target.value)}
      onBlur={() => { setEditing(false); if (v !== row.title) run(() => updateRowTitle(row.id, v)); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(row.title); setEditing(false); } }} />;
  }
  return (
    <div className="group/title flex h-full min-h-[32px] items-center gap-1 px-2">
      {row.icon && <span>{row.icon}</span>}
      <Link href={`/p/${row.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{row.title || <span className="text-faint">Untitled</span>}</Link>
      {canEdit && <button className="rounded px-1 text-[11px] text-muted opacity-0 hover:bg-active group-hover/title:opacity-100" onClick={() => setEditing(true)}>Rename</button>}
      <Link href={`/p/${row.id}`} className="rounded border border-line px-1 text-[11px] text-muted opacity-0 hover:bg-active group-hover/title:opacity-100">Open</Link>
    </div>
  );
}

function RowMenu({ row, canEdit }: { row: DbRow; canEdit: boolean }) {
  const { run } = useAction();
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <Popover trigger={({ toggle }) => <button title="More options" className="icon-btn opacity-0 group-hover/row:opacity-100" onClick={toggle}><MoreHorizontal size={14} /></button>}>
      {(close) => (
        <>
          <MenuItem icon={<FileText size={14} />} onClick={() => { close(); router.push(`/p/${row.id}`); }}>Open as page</MenuItem>
          <MenuItem icon={<Copy size={14} />} onClick={() => { close(); run(() => duplicateRow(row.id)); }}>Duplicate</MenuItem>
          <MenuItem icon={<Trash2 size={14} />} danger onClick={() => { close(); run(() => deleteRows([row.id])); }}>Delete</MenuItem>
        </>
      )}
    </Popover>
  );
}

type ViewProps = { data: DatabaseData; rows: DbRow[]; visible: Property[]; newRow: (g?: { prop: string; key: string }, extra?: Record<string, any>, open?: boolean) => Promise<string | undefined> };

function TableView({ data, view, rows, visible, newRow }: ViewProps & { view: View }) {
  const { users } = useSession();
  const groupProp = data.properties.find((p) => p.id === view.config.groupBy);
  const groups = groupRows(rows, groupProp, users);
  const widths = view.config.widths ?? {};
  const w = (id: string) => widths[id] ?? (id === "__title" ? 280 : 180);
  const [fresh, setFresh] = useState<string | null>(null);
  const totalW = w("__title") + visible.reduce((s, p) => s + w(p.id), 0) + 36 + 36;
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: totalW }}>
        <div className="flex border-b border-line">
          <div className="w-[36px] shrink-0" />
          <div className="shrink-0 border-r border-line" style={{ width: w("__title") }}><div className="flex h-[33px] items-center gap-1.5 px-2 text-[13px] text-muted"><PropIcon type="title" />Name</div></div>
          {visible.map((p) => <div key={p.id} className="shrink-0 border-r border-line" style={{ width: w(p.id) }}><PropertyHeader prop={p} data={data} /></div>)}
          <AddPropertyButton data={data} />
        </div>
        {groups.map((g) => (
          <div key={g.key}>
            {groupProp && (
              <div className="flex items-center gap-2 px-2 pb-1 pt-4 text-sm">
                {groupProp.type === "status" ? <StatusPill o={groupProp.config.options?.find((o) => o.id === g.key) ?? { id: "", name: g.label, color: "default" }} /> : <OptionPill o={{ id: g.key, name: g.label, color: g.color }} />}
                <span className="text-faint">{g.rows.length}</span>
              </div>
            )}
            {g.rows.map((r) => (
              <div key={r.id} className="group/row flex border-b border-line hover:bg-[var(--bg-hover)]/40">
                <div className="flex w-[36px] shrink-0 items-center justify-center"><RowMenu row={r} canEdit={data.canEdit} /></div>
                <div className="shrink-0 border-r border-line" style={{ width: w("__title") }}><RowTitle row={r} canEdit={data.canEdit} autoEdit={fresh === r.id} /></div>
                {visible.map((p) => (
                  <div key={p.id} className="shrink-0 border-r border-line text-[14px]" style={{ width: w(p.id) }}>
                    <CellEditor row={r} prop={p} props={data.properties} canEdit={data.canEdit} relationTitles={data.relationTitles[p.id]} compact />
                  </div>
                ))}
              </div>
            ))}
            {data.canEdit && (
              <button className="flex h-[33px] w-full items-center gap-1.5 border-b border-line pl-10 text-sm text-faint hover:bg-hover"
                onClick={async () => { const id = await newRow(groupProp ? { prop: groupProp.id, key: g.key } : undefined, undefined, false); if (id) setFresh(id); }}>
                <Plus size={14} />New row
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function BoardView({ data, view, rows, visible, newRow }: ViewProps & { view: View }) {
  const { users } = useSession();
  const { run } = useAction();
  const groupProp = data.properties.find((p) => p.id === view.config.groupBy);
  const [over, setOver] = useState<string | null>(null);
  if (!groupProp) return <div className="py-10 text-center text-sm text-muted">Board views group cards by a Select, Status or Person property. Choose one in view settings (⚙).</div>;
  const groups = groupRows(rows, groupProp, users).filter((g) => g.key !== "__none" || g.rows.length);
  const shown = visible.filter((p) => p.id !== groupProp.id);
  return (
    <div className="flex gap-3 overflow-x-auto pb-4 pt-2">
      {groups.map((g) => (
        <div key={g.key} className={cx("flex w-[260px] shrink-0 flex-col gap-2 rounded-lg p-1.5", over === g.key && "bg-active")}
          onDragOver={(e) => { e.preventDefault(); setOver(g.key); }} onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const id = e.dataTransfer.getData("text/row");
            if (!id || !data.canEdit) return;
            const v = groupProp.type === "multi_select" || groupProp.type === "person" ? (g.key === "__none" ? [] : [g.key]) : groupProp.type === "checkbox" ? g.key === "true" : g.key === "__none" ? null : g.key;
            run(() => setCell(id, groupProp.id, v));
          }}>
          <div className="flex items-center gap-2 px-1 text-sm">
            {groupProp.type === "status" ? <StatusPill o={groupProp.config.options?.find((o) => o.id === g.key) ?? { id: "", name: g.label, color: "default" }} /> : <OptionPill o={{ id: g.key, name: g.label, color: g.color }} />}
            <span className="text-faint">{g.rows.length}</span>
          </div>
          {g.rows.map((r) => (
            <Link key={r.id} href={`/p/${r.id}`} draggable={data.canEdit} onDragStart={(e) => e.dataTransfer.setData("text/row", r.id)}
              className="card flex flex-col gap-1.5 p-2.5 shadow-sm hover:bg-hover">
              <div className="font-medium">{r.icon} {r.title || <span className="text-faint">Untitled</span>}</div>
              {shown.map((p) => {
                const d = <CellDisplay row={r} prop={p} props={data.properties} relationTitles={data.relationTitles[p.id]} compact />;
                return d ? <div key={p.id} className="text-[13px]">{d}</div> : null;
              })}
            </Link>
          ))}
          {data.canEdit && <button className="btn justify-start text-faint" onClick={() => newRow({ prop: groupProp.id, key: g.key })}><Plus size={14} />New</button>}
        </div>
      ))}
    </div>
  );
}

function ListView({ data, rows, visible, newRow }: ViewProps) {
  return (
    <div className="flex flex-col">
      {rows.map((r) => (
        <div key={r.id} className="group/row flex items-center gap-3 border-b border-line py-1 hover:bg-hover">
          <Link href={`/p/${r.id}`} className="flex min-w-0 flex-1 items-center gap-2 px-1 font-medium"><span>{r.icon ?? <FileText size={15} className="text-faint" />}</span><span className="truncate">{r.title || "Untitled"}</span></Link>
          <div className="flex shrink-0 items-center gap-3 text-[13px]">
            {visible.slice(0, 4).map((p) => <span key={p.id} className="max-w-[180px] truncate"><CellDisplay row={r} prop={p} props={data.properties} relationTitles={data.relationTitles[p.id]} compact /></span>)}
          </div>
          <RowMenu row={r} canEdit={data.canEdit} />
        </div>
      ))}
      {data.canEdit && <button className="btn mt-1 justify-start text-faint" onClick={() => newRow()}><Plus size={14} />New</button>}
    </div>
  );
}

function GalleryView({ data, rows, visible, newRow }: ViewProps) {
  const fileProp = data.properties.find((p) => p.type === "files");
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 pt-2">
      {rows.map((r) => {
        const img = fileProp ? (r.cells[fileProp.id] as { url: string; name: string }[] | undefined)?.find((f) => /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name)) : undefined;
        return (
          <Link key={r.id} href={`/p/${r.id}`} className="card overflow-hidden shadow-sm hover:bg-hover">
            <div className="flex h-[120px] items-center justify-center border-b border-line bg-subtle">
              {img ? <img src={img.url} alt="" className="h-full w-full object-cover" /> : <span className="text-3xl opacity-60">{r.icon ?? <ImageIcon size={28} className="text-faint" />}</span>}
            </div>
            <div className="flex flex-col gap-1 p-2.5">
              <div className="font-medium">{r.title || "Untitled"}</div>
              {visible.map((p) => {
                const d = <CellDisplay row={r} prop={p} props={data.properties} relationTitles={data.relationTitles[p.id]} compact />;
                return d ? <div key={p.id} className="text-[13px]">{d}</div> : null;
              })}
            </div>
          </Link>
        );
      })}
      {data.canEdit && <button className="card flex h-[120px] items-center justify-center gap-1 text-faint hover:bg-hover" onClick={() => newRow()}><Plus size={15} />New</button>}
    </div>
  );
}

function rowDate(r: DbRow, p: Property | undefined, tz: string): { start: string; end: string } | null {
  if (!p) return null;
  if (p.type === "created_time") return { start: dayKey(r.created_at, tz), end: dayKey(r.created_at, tz) };
  if (p.type === "edited_time") return { start: dayKey(r.updated_at, tz), end: dayKey(r.updated_at, tz) };
  const v = r.cells[p.id];
  if (!v?.start) return null;
  return { start: v.start, end: v.end && v.end >= v.start ? v.end : v.start };
}

function CalendarView({ data, view, rows, newRow }: { data: DatabaseData; view: View; rows: DbRow[]; newRow: ViewProps["newRow"] }) {
  const { tz } = useSession();
  const [month, setMonth] = useState(todayKey(tz).slice(0, 7));
  const p = data.properties.find((x) => x.id === view.config.dateProp);
  if (!p) return <div className="py-10 text-center text-sm text-muted">Choose a date property for this calendar in view settings (⚙).</div>;
  const days = monthDays(month);
  const lead = (weekday(days[0]) + 6) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const today = todayKey(tz);
  return (
    <div className="pt-2">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-lg font-semibold">{monthLabel(month)}</span>
        <button title="Earlier" className="icon-btn" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
        <button className="btn h-7" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
        <button title="Later" className="icon-btn" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
      </div>
      <div className="grid grid-cols-7 border-l border-t border-line text-[13px]">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="border-b border-r border-line px-2 py-1 text-xs text-faint">{d}</div>)}
        {cells.map((d, i) => (
          <div key={i} className={cx("group/day min-h-[110px] border-b border-r border-line p-1", !d && "bg-subtle/50")}>
            {d && (
              <>
                <div className="flex items-center justify-between">
                  {data.canEdit && p.type === "date" ? <button title="Add" className="icon-btn h-5 w-5 opacity-0 group-hover/day:opacity-100" onClick={() => newRow(undefined, { [p.id]: { start: d } })}><Plus size={12} /></button> : <span />}
                  <span className={cx("px-1 text-xs", d === today && "rounded-full bg-danger px-1.5 font-semibold text-[var(--danger-fg)]")}>{Number(d.slice(8))}</span>
                </div>
                <div className="mt-1 flex flex-col gap-0.5">
                  {rows.filter((r) => { const rd = rowDate(r, p, tz); return rd && rd.start <= d && rd.end >= d; }).map((r) => (
                    <Link key={r.id} href={`/p/${r.id}`} className="truncate rounded bg-[var(--bg)] px-1.5 py-0.5 shadow-sm ring-1 ring-[var(--border)] hover:bg-hover">{r.title || "Untitled"}</Link>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function TimelineView({ data, view, rows }: { data: DatabaseData; view: View; rows: DbRow[] }) {
  const { tz } = useSession();
  const p = data.properties.find((x) => x.id === view.config.dateProp);
  const [start, setStart] = useState(addDays(todayKey(tz), -7));
  const ref = useRef<HTMLDivElement>(null);
  if (!p) return <div className="py-10 text-center text-sm text-muted">Choose a date property (with start and end dates) in view settings (⚙).</div>;
  const span = 42;
  const days = Array.from({ length: span }, (_, i) => addDays(start, i));
  const DW = 32;
  const dated = rows.map((r) => ({ r, d: rowDate(r, p, tz) })).filter((x) => x.d) as { r: DbRow; d: { start: string; end: string } }[];
  const undated = rows.length - dated.length;
  const idx = (day: string) => Math.round((Date.parse(day) - Date.parse(start)) / 86400000);
  const today = todayKey(tz);
  return (
    <div className="pt-2">
      <div className="mb-2 flex items-center gap-2">
        <button title="Earlier" className="icon-btn" onClick={() => setStart(addDays(start, -14))}><ChevronLeft size={16} /></button>
        <button className="btn h-7" onClick={() => setStart(addDays(today, -7))}>Today</button>
        <button title="Later" className="icon-btn" onClick={() => setStart(addDays(start, 14))}><ChevronRight size={16} /></button>
        {undated > 0 && <span className="text-xs text-faint">{undated} rows without dates aren't shown</span>}
      </div>
      <div ref={ref} className="overflow-x-auto border border-line">
        <div style={{ width: 220 + span * DW }}>
          <div className="flex border-b border-line text-[11px] text-faint">
            <div className="w-[220px] shrink-0 border-r border-line px-2 py-1">Name</div>
            {days.map((d) => <div key={d} className={cx("shrink-0 py-1 text-center", d === today && "font-bold text-danger", weekday(d) % 6 === 0 && "bg-subtle")} style={{ width: DW }}>{Number(d.slice(8))}</div>)}
          </div>
          {dated.map(({ r, d }) => {
            const a = Math.max(0, idx(d.start)), b = Math.min(span - 1, idx(d.end));
            return (
              <div key={r.id} className="relative flex h-9 items-center border-b border-line">
                <Link href={`/p/${r.id}`} className="w-[220px] shrink-0 truncate border-r border-line px-2 text-sm hover:underline">{r.title || "Untitled"}</Link>
                {b >= 0 && a < span && (
                  <Link href={`/p/${r.id}`} className="absolute h-6 truncate rounded-md bg-[rgba(35,131,226,0.25)] px-2 text-xs leading-6 ring-1 ring-[rgba(35,131,226,0.5)] hover:bg-[rgba(35,131,226,0.35)]"
                    style={{ left: 220 + a * DW + 2, width: (b - a + 1) * DW - 4 }}>{r.title}</Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ChartView({ data, view, rows, users }: { data: DatabaseData; view: View; rows: DbRow[]; users: { id: string; name: string }[] }) {
  const p = data.properties.find((x) => x.id === view.config.groupBy);
  if (!p) return <div className="py-10 text-center text-sm text-muted">Choose a property to chart by in view settings (⚙).</div>;
  const groups = groupRows(rows, p, users).filter((g) => g.rows.length);
  const max = Math.max(1, ...groups.map((g) => g.rows.length));
  const palette = ["#2383e2", "#0f9d58", "#d9730d", "#9065b0", "#e03e3e", "#dfab01", "#0b6e99", "#ad1a72", "#64473a", "#9b9a97"];
  if (view.config.chartType === "donut") {
    const total = groups.reduce((s, g) => s + g.rows.length, 0) || 1;
    let acc = 0;
    const stops = groups.map((g, i) => { const from = acc; acc += (g.rows.length / total) * 100; return `${palette[i % palette.length]} ${from}% ${acc}%`; }).join(", ");
    return (
      <div className="flex flex-wrap items-center gap-8 py-6">
        <div className="relative h-48 w-48 rounded-full" style={{ background: `conic-gradient(${stops})` }}>
          <div className="absolute inset-8 flex flex-col items-center justify-center rounded-full bg-bg"><span className="text-2xl font-bold">{total}</span><span className="text-xs text-faint">rows</span></div>
        </div>
        <div className="flex flex-col gap-1 text-sm">
          {groups.map((g, i) => <div key={g.key} className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm" style={{ background: palette[i % palette.length] }} />{g.label}<span className="text-faint">{g.rows.length} · {Math.round((g.rows.length / total) * 100)}%</span></div>)}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 py-4">
      {groups.map((g, i) => (
        <div key={g.key} className="flex items-center gap-3 text-sm">
          <span className="w-40 shrink-0 truncate text-right">{g.label}</span>
          <div className="h-6 flex-1 rounded bg-subtle">
            <div className="flex h-full items-center justify-end rounded pr-2 text-xs font-medium" style={{ color: readableOn(palette[i % palette.length]), width: `${(g.rows.length / max) * 100}%`, background: palette[i % palette.length], minWidth: 24 }}>{g.rows.length}</div>
          </div>
        </div>
      ))}
      {!groups.length && <div className="text-sm text-faint">No data.</div>}
    </div>
  );
}

/** Property panel shown at the top of a row page. */
export function RowProperties({ data, row }: { data: DatabaseData; row: DbRow }) {
  return (
    <div className="mt-3 flex flex-col">
      {data.properties.map((p) => (
        <div key={p.id} className="prop-row">
          <div className="prop-label w-[180px]"><PropIcon type={p.type} /><span className="truncate">{p.name}</span></div>
          <div className="min-w-0 flex-1"><CellEditor row={row} prop={p} props={data.properties} canEdit={data.canEdit} relationTitles={data.relationTitles[p.id]} className="-ml-2 rounded" /></div>
        </div>
      ))}
      <div className="-ml-2 mt-1"><AddPropertyButtonWide data={data} /></div>
    </div>
  );
}

function AddPropertyButtonWide({ data }: { data: DatabaseData }) {
  const { run } = useAction();
  if (!data.canEdit) return null;
  return (
    <Popover width={220} trigger={({ toggle }) => <button className="btn text-faint" onClick={toggle}><Plus size={14} />Add a property</button>}>
      {(close) => PROP_TYPES.map((t) => <MenuItem key={t.id} icon={<PropIcon type={t.id} />} onClick={() => { close(); run(() => addProperty(data.id, t.id)); }}>{t.label}</MenuItem>)}
    </Popover>
  );
}
