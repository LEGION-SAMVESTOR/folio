// Daily client summary: one card per client with what was done on each task, by whom,
// status changes, and blockers / client feedback called out. Pure, so it is unit-tested.

export type SumEntry = {
  id: string; task_id: string; task_title: string; task_number: number; task_team: string | null; task_status: string; task_pending: string;
  client_id: string; client_name: string; client_code: string | null; client_kind: string; client_color: string;
  author_id: string; type: string; text: string; images: string; created_at: number; minutes: number | null;
};
export type SumActivity = { action: string; user_id: string; client_id: string | null; task_id: string | null; task_title: string | null; meta: string; at: number };

export type TaskSummary = {
  task_id: string; title: string; number: number; team: string | null; status: string; pending: string;
  entries: { author_id: string; at: number; type: string; text: string; images: number; minutes: number | null }[];
  changes: { user_id: string; at: number; from: string; to: string }[];
  people: string[];
  flagged: boolean; // has a blocker or client feedback today
};
export type ClientSummary = {
  client_id: string; name: string; code: string | null; kind: string; color: string;
  tasks: TaskSummary[]; people: string[]; entries: number; blockers: number; feedback: number; minutes: number;
};

const parseMeta = (m: string) => { try { return JSON.parse(m || "{}"); } catch { return {}; } };

export function buildClientSummaries(entries: SumEntry[], activity: SumActivity[],
  clients: Map<string, { name: string; code: string | null; kind: string; color: string }>): ClientSummary[] {
  const byClient = new Map<string, ClientSummary>();
  const ensureClient = (id: string, fallback?: { name: string; code: string | null; kind: string; color: string }) => {
    if (!byClient.has(id)) {
      const c = clients.get(id) ?? fallback ?? { name: "Unknown", code: null, kind: "client", color: "#999" };
      byClient.set(id, { client_id: id, name: c.name, code: c.code, kind: c.kind, color: c.color, tasks: [], people: [], entries: 0, blockers: 0, feedback: 0, minutes: 0 });
    }
    return byClient.get(id)!;
  };
  const taskMap = new Map<string, TaskSummary>();
  const ensureTask = (cs: ClientSummary, id: string, init: Omit<TaskSummary, "entries" | "changes" | "people" | "flagged">) => {
    if (!taskMap.has(id)) {
      const t: TaskSummary = { ...init, entries: [], changes: [], people: [], flagged: false };
      taskMap.set(id, t);
      cs.tasks.push(t);
    }
    return taskMap.get(id)!;
  };
  for (const e of [...entries].sort((a, b) => a.created_at - b.created_at)) {
    const cs = ensureClient(e.client_id, { name: e.client_name, code: e.client_code, kind: e.client_kind, color: e.client_color });
    const t = ensureTask(cs, e.task_id, { task_id: e.task_id, title: e.task_title, number: e.task_number, team: e.task_team, status: e.task_status, pending: e.task_pending });
    let imgs = 0;
    try { imgs = (JSON.parse(e.images || "[]") as unknown[]).length; } catch {}
    t.entries.push({ author_id: e.author_id, at: e.created_at, type: e.type, text: e.text.trim(), images: imgs, minutes: e.minutes });
    if (!t.people.includes(e.author_id)) t.people.push(e.author_id);
    if (!cs.people.includes(e.author_id)) cs.people.push(e.author_id);
    cs.entries++;
    cs.minutes += e.minutes ?? 0;
    if (e.type === "blocker") { cs.blockers++; t.flagged = true; }
    if (e.type === "feedback") { cs.feedback++; t.flagged = true; }
  }
  for (const a of [...activity].sort((x, y) => x.at - y.at)) {
    if (!a.client_id || !a.task_id) continue;
    if (a.action !== "task.status" && a.action !== "task.completed" && a.action !== "task.created") continue;
    const cs = ensureClient(a.client_id);
    const existing = taskMap.get(a.task_id);
    const t = existing ?? ensureTask(cs, a.task_id, { task_id: a.task_id, title: a.task_title ?? "Task", number: 0, team: null, status: "", pending: "" });
    const m = parseMeta(a.meta);
    // a status that was undone never happened as far as the client report goes
    if (m.undo) {
      const i = t.changes.findLastIndex((c) => c.from === String(m.to) && c.to === String(m.from));
      if (i >= 0) { t.changes.splice(i, 1); continue; }
    }
    if (a.action === "task.created") t.changes.push({ user_id: a.user_id, at: a.at, from: "", to: "created" });
    else if (m.from !== undefined) t.changes.push({ user_id: a.user_id, at: a.at, from: String(m.from), to: String(m.to) });
    if (!t.people.includes(a.user_id)) t.people.push(a.user_id);
    if (!cs.people.includes(a.user_id)) cs.people.push(a.user_id);
  }
  // flagged tasks first, then most active
  for (const cs of byClient.values()) cs.tasks.sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.entries.length - a.entries.length);
  return [...byClient.values()];
}

const oneLine = (s: string, max = 220) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
};

/** WhatsApp / email text for one or more client cards. *bold* renders in WhatsApp; plain elsewhere. */
export function summaryMessage(cards: ClientSummary[], o: {
  dayLabel: string; statusLabel: (id: string) => string; name: (id: string) => string; time: (ms: number) => string; withNames?: boolean;
}): string {
  const out: string[] = [];
  for (const c of cards) {
    if (out.length) out.push("");
    out.push(`*${c.code ? `${c.code} · ` : ""}${c.name}* — ${o.dayLabel}`);
    for (const t of c.tasks) {
      const st = t.status ? ` — ${o.statusLabel(t.status)}` : "";
      out.push(`• ${t.title}${t.team ? ` [${t.team}]` : ""}${st}`);
      for (const e of t.entries) {
        const who = o.withNames === false ? "" : ` (${o.name(e.author_id)}, ${o.time(e.at)})`;
        const pre = e.type === "blocker" ? "⚠ Blocker: " : e.type === "feedback" ? "💬 Client feedback: " : "– ";
        const img = e.images ? ` [${e.images} image${e.images === 1 ? "" : "s"}]` : "";
        if (e.text || e.images) out.push(`   ${pre}${oneLine(e.text) || "Images added"}${img}${who}`);
      }
      for (const ch of t.changes) {
        if (ch.to === "created") out.push(`   ↳ task created${o.withNames === false ? "" : ` by ${o.name(ch.user_id)}`}`);
        else out.push(`   ↳ ${o.statusLabel(ch.from)} → ${o.statusLabel(ch.to)}`);
      }
      if (t.pending) out.push(`   Pending: ${oneLine(t.pending, 160)}`);
    }
  }
  return out.join("\n");
}
