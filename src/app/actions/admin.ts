"use server";
import { safe } from "@/lib/safe-action";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireMe } from "@/lib/server/session";
import { get, now, run, setSetting, tx, uid } from "@/lib/db";
import { cleanLoginId, hashPassword, loginIdProblem, tempPassword } from "@/lib/password";
import { createPerson, loginIdTaken, setAccount } from "@/lib/server/accounts";
import { makeBackup, restoreBackup } from "@/lib/backup";
import { logActivity } from "@/lib/activity";

const refresh = () => revalidatePath("/", "layout");

/** Makes a person with an ID and a temporary password (returned once, for the admin to pass on). */
async function addUser__impl(name: string, loginIdRaw: string, isAdmin = false) {
  const me = await requireAdmin();
  const n = name.trim().slice(0, 60);
  const loginId = cleanLoginId(loginIdRaw);
  if (!n) throw new Error("Name required");
  const p = loginIdProblem(loginId);
  if (p) throw new Error(p);
  if (loginIdTaken(loginId)) throw new Error("That ID is already taken");
  if (get("SELECT 1 FROM users WHERE lower(name) = lower(?) AND active = 1", n)) throw new Error("Someone already has that name");
  const password = tempPassword();
  tx(() => createPerson({ name: n, loginId, pass: hashPassword(password), admin: isAdmin, mustChange: true }));
  logActivity(me.id, "user.added", { summary: n });
  refresh();
  return { name: n, loginId, password };
}

/** Sets a person's ID and gives them a new temporary password. Signs them out everywhere. */
async function resetLogin__impl(userId: string, loginIdRaw: string) {
  const me = await requireAdmin();
  const u = get<{ name: string }>("SELECT name FROM users WHERE id = ?", userId);
  if (!u) throw new Error("Person not found");
  if (userId === me.id) throw new Error("Change your own password from the menu under your name");
  const loginId = cleanLoginId(loginIdRaw);
  const p = loginIdProblem(loginId);
  if (p) throw new Error(p);
  if (loginIdTaken(loginId, userId)) throw new Error("That ID is already taken");
  const password = tempPassword();
  setAccount(userId, { loginId, pass: hashPassword(password), mustChange: true });
  refresh();
  return { name: u.name, loginId, password };
}

async function acceptRequest__impl(id: string, team: string | null) {
  const me = await requireAdmin();
  const r = get<{ name: string; login_id: string; pass: string }>("SELECT * FROM signup_requests WHERE id = ?", id);
  if (!r) throw new Error("That request is already handled");
  let name = r.name;
  for (let i = 2; get("SELECT 1 FROM users WHERE lower(name) = lower(?) AND active = 1", name); i++) name = `${r.name} (${i})`;
  tx(() => {
    const userId = createPerson({ name, loginId: r.login_id, pass: r.pass });
    if (team && ["SD", "CRO", "GD"].includes(team)) run("UPDATE users SET team = ? WHERE id = ?", team, userId);
    run("DELETE FROM signup_requests WHERE id = ?", id);
  });
  logActivity(me.id, "user.added", { summary: name });
  refresh();
}

async function declineRequest__impl(id: string) {
  await requireAdmin();
  run("DELETE FROM signup_requests WHERE id = ?", id);
  refresh();
}

async function updateUser__impl(id: string, patch: { name?: string; color?: string; is_admin?: boolean; active?: boolean; avatar?: string | null; team?: string | null }) {
  const me = await requireMe();
  if (id !== me.id && !me.is_admin) throw new Error("Admins only");
  if (!me.is_admin && (patch.is_admin !== undefined || patch.active !== undefined)) throw new Error("Admins only");
  if (id === me.id && (patch.is_admin === false || patch.active === false)) {
    const admins = get<{ n: number }>("SELECT count(*) AS n FROM users WHERE is_admin = 1 AND active = 1")?.n ?? 0;
    if (admins <= 1) throw new Error("You're the only admin — make someone else admin first");
  }
  const sets: string[] = []; const params: any[] = [];
  if (patch.name !== undefined && patch.name.trim()) { sets.push("name = ?"); params.push(patch.name.trim().slice(0, 60)); }
  if (patch.color) { sets.push("color = ?"); params.push(patch.color); }
  if (patch.avatar !== undefined) { sets.push("avatar = ?"); params.push(patch.avatar); }
  if (patch.is_admin !== undefined) { sets.push("is_admin = ?"); params.push(patch.is_admin ? 1 : 0); }
  if (patch.active !== undefined) { sets.push("active = ?"); params.push(patch.active ? 1 : 0); }
  if (patch.team !== undefined) { sets.push("team = ?"); params.push(["SD", "CRO", "GD"].includes(String(patch.team)) ? patch.team : null); }
  if (!sets.length) return;
  run(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`, ...params, id);
  if (patch.active === false) run("UPDATE accounts SET session_v = session_v + 1 WHERE user_id = ?", id);
  refresh();
}

async function saveSetting__impl(key: "allow_self_signup" | "workspace_name", value: string) {
  await requireAdmin();
  setSetting(key, value);
  refresh();
}

async function addAnnouncement__impl(body: string) {
  const me = await requireAdmin();
  const text = body.trim().slice(0, 2000);
  if (!text) return;
  run("INSERT INTO announcements (id, body, created_by, created_at, active) VALUES (?,?,?,?,1)", uid(), text, me.id, now());
  refresh();
}
async function setAnnouncementActive__impl(id: string, active: boolean) {
  await requireAdmin();
  run("UPDATE announcements SET active = ? WHERE id = ?", active ? 1 : 0, id);
  refresh();
}

async function backupNow__impl() {
  const me = await requireAdmin();
  const name = makeBackup("manual");
  logActivity(me.id, "backup.created", { summary: name });
  refresh();
  return name;
}

async function restoreFromBackup__impl(name: string) {
  await requireAdmin();
  restoreBackup(name);
  // Restart so every connection (including live-editing docs held in memory) reloads from the restored file.
  setTimeout(() => process.exit(0), 800);
  return true;
}

async function addWebhook__impl(url: string, events: string) {
  await requireAdmin();
  if (!/^https?:\/\//.test(url)) throw new Error("URL must start with http(s)://");
  const ev = events.split(",").map((e) => e.trim()).filter(Boolean);
  run("INSERT INTO webhooks (id, url, events, active, created_at) VALUES (?,?,?,1,?)", uid(), url, JSON.stringify(ev.length ? ev : ["*"]), now());
  refresh();
}
async function removeWebhook__impl(id: string) {
  await requireAdmin();
  run("DELETE FROM webhooks WHERE id = ?", id);
  refresh();
}

async function createApiToken__impl(name: string) {
  const me = await requireAdmin();
  const token = "folio_" + crypto.randomBytes(24).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  run("INSERT INTO api_tokens (id, name, token_hash, user_id, created_at) VALUES (?,?,?,?,?)", uid(), name.slice(0, 60) || "token", hash, me.id, now());
  refresh();
  return token; // shown once
}
async function revokeApiToken__impl(id: string) {
  await requireAdmin();
  run("DELETE FROM api_tokens WHERE id = ?", id);
  refresh();
}

export const addUser = safe(addUser__impl);
export const resetLogin = safe(resetLogin__impl);
export const acceptRequest = safe(acceptRequest__impl);
export const declineRequest = safe(declineRequest__impl);
export const updateUser = safe(updateUser__impl);
export const saveSetting = safe(saveSetting__impl);
export const addAnnouncement = safe(addAnnouncement__impl);
export const setAnnouncementActive = safe(setAnnouncementActive__impl);
export const backupNow = safe(backupNow__impl);
export const restoreFromBackup = safe(restoreFromBackup__impl);
export const addWebhook = safe(addWebhook__impl);
export const removeWebhook = safe(removeWebhook__impl);
export const createApiToken = safe(createApiToken__impl);
export const revokeApiToken = safe(revokeApiToken__impl);
