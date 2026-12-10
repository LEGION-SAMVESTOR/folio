import { all, now, run, uid } from "./db";

export type LogInput = {
  clientId?: string | null; taskId?: string | null; pageId?: string | null; entryId?: string | null;
  summary?: string; meta?: Record<string, unknown>;
};

/** Append-only activity log; also fans out to webhooks. Never update or delete rows here. */
export function logActivity(userId: string, action: string, input: LogInput = {}) {
  const at = now();
  run(
    "INSERT INTO activity_log (user_id, action, client_id, task_id, page_id, entry_id, summary, meta, at) VALUES (?,?,?,?,?,?,?,?,?)",
    userId, action, input.clientId ?? null, input.taskId ?? null, input.pageId ?? null, input.entryId ?? null,
    input.summary ?? "", JSON.stringify(input.meta ?? {}), at,
  );
  fireWebhooks(action, { userId, action, ...input, at });
}

function fireWebhooks(event: string, payload: unknown) {
  let hooks: { url: string; events: string }[] = [];
  try {
    hooks = all("SELECT url, events FROM webhooks WHERE active = 1");
  } catch { return; }
  for (const h of hooks) {
    const events: string[] = JSON.parse(h.events || '["*"]');
    if (!events.includes("*") && !events.includes(event)) continue;
    fetch(h.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event, payload }), signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
}

export function notify(userIds: string[], actorId: string | null, n: { kind: string; targetType?: string; targetId?: string; title: string; body?: string }) {
  const at = now();
  for (const u of new Set(userIds)) {
    if (!u || u === actorId) continue;
    run(
      "INSERT INTO notifications (id, user_id, kind, actor_id, target_type, target_id, title, body, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
      uid(), u, n.kind, actorId, n.targetType ?? null, n.targetId ?? null, n.title, n.body ?? "", at,
    );
  }
}

export function recordView(targetType: string, targetId: string, userId: string) {
  run("INSERT INTO views_log (target_type, target_id, user_id, at) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET at = excluded.at", targetType, targetId, userId, now());
  run("INSERT INTO view_counts (target_type, target_id, count) VALUES (?,?,1) ON CONFLICT DO UPDATE SET count = count + 1", targetType, targetId);
}
