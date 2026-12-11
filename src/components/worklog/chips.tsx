"use client";
import { ENTRY_TYPES, PRIORITIES } from "@/lib/types";
import { taskAge } from "@/lib/taskage";
import { useSession } from "../session";
import { cx } from "../ui";

const tint = (hex: string, a = 0.14) => {
  if (hex.startsWith("var(")) return `color-mix(in srgb, ${hex} ${Math.round(a * 100)}%, transparent)`;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** The colour as readable text: pulled toward the page's own text colour, so it holds up on any theme. */
const ink = (c: string) => `color-mix(in oklab, ${c} 58%, var(--fg))`;
/** Personal colour override (set by appearance settings) with the shared colour as fallback. */
const personal = (kind: string, id: string, fallback: string) => `var(--${kind}-${id}, ${fallback})`;

const STATUS_EMOJI: Record<string, string> = {
  to_be_started: "⚪", in_progress: "🔵", checking: "🟠", under_updation: "🟣", pending: "🟡", hold: "🟤",
  paused: "⏸️", preview_sent: "👀", message_sent: "✉️", internal: "🏠", done: "✅", cancelled: "✖️",
};

/** STABLE classes: .status-chip .status-dot .status-emoji .status-label */
export function StatusChip({ status, className }: { status: string; className?: string }) {
  const { status: def } = useSession();
  const s = def(status);
  const c = personal("status", s.id, s.color);
  return (
    <span className={cx("chip status-chip", className)} data-status={s.id} data-kind={s.kind} style={{ background: tint(c, 0.18), color: ink(c) }}>
      <span className="status-dot h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />
      <span className="status-emoji hidden">{STATUS_EMOJI[s.id] ?? "•"}</span>
      <span className="status-label min-w-0 truncate">{s.label}</span>
    </span>
  );
}

export function PriorityChip({ priority, className }: { priority: string; className?: string }) {
  const p = PRIORITIES.find((x) => x.id === priority) ?? PRIORITIES[2];
  const c = personal("priority", p.id, p.color);
  return <span className={cx("chip priority-chip", className)} data-priority={p.id} style={{ background: tint(c, 0.16), color: ink(c) }}>{p.label}</span>;
}

export function EntryTypeChip({ type }: { type: string }) {
  const t = ENTRY_TYPES.find((x) => x.id === type) ?? ENTRY_TYPES[0];
  const c = personal("entry", t.id, t.color);
  return <span className="chip entry-type-chip" data-entry-type={t.id} style={{ background: tint(c, 0.16), color: ink(c) }}>{t.label}</span>;
}

export function TeamChip({ team }: { team: string | null | undefined }) {
  if (!team) return null;
  return <span className="chip team-chip border border-line font-semibold tracking-wide text-muted">{team}</span>;
}

/** STABLE classes: .client-badge .client-badge-letter .client-badge-logo */
export function ClientChip({ name, color, code, kind, logo, className, short }: {
  name: string; color: string; code?: string | null; kind?: string; logo?: string | null; className?: string; short?: boolean;
}) {
  const label = short && code ? code : name;
  return (
    <span className={cx("chip client-badge max-w-[200px]", className)} data-kind={kind} style={{ background: tint(color, 0.2), color: ink(color) }} title={code ? `${code} · ${name}` : name}>
      {logo ? <img src={logo} alt="" className="client-badge-logo h-3.5 w-3.5 shrink-0 rounded-sm object-cover" />
        : <span className="client-badge-letter h-2 w-2 shrink-0 rounded-sm" style={{ background: color }} />}
      {code && !short && <span className="font-semibold">{code}</span>}
      <span className="truncate">{label}</span>
      {kind === "internal" && !short && <span className="ml-0.5 rounded-sm border border-current px-1 text-[10px] uppercase leading-[14px] opacity-70">internal</span>}
    </span>
  );
}

/** "34d": how long an open task has sat in its status. Grey, then amber, then red. */
export function AgeChip({ task, className }: { task: { status: string; status_changed_at: number | null; created_at: number }; className?: string }) {
  const { status, tz } = useSession();
  const def = status(task.status);
  const a = taskAge(task, def.kind, tz);
  if (!a) return null;
  const c = a.level === "red" ? "var(--danger)" : a.level === "amber" ? "color-mix(in srgb, var(--warning) 62%, var(--fg))" : "var(--fg-muted)";
  return (
    <span className={cx("chip age-chip tabular-nums", className)} data-age={a.level} title={`${def.label} for ${a.days} ${a.days === 1 ? "day" : "days"}`}
      style={{ color: c, background: a.level === "fresh" ? "var(--bg-subtle)" : a.level === "red" ? "color-mix(in srgb, var(--danger) 12%, transparent)" : "color-mix(in srgb, var(--warning) 18%, transparent)" }}>
      {a.days}d
    </span>
  );
}

export { tint };
