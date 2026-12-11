"use server";
import { safe } from "@/lib/safe-action";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, sign } from "@/lib/auth-core";
import { all, get, getSetting, now, run, tx, uid } from "@/lib/db";
import { checkPassword, cleanLoginId, hashPassword, loginIdProblem, passwordProblem } from "@/lib/password";
import { checkThrottle, clearSetupCode, clearTries, createPerson, loginIdTaken, needsSetup, setAccount, setupCode, wrongTry } from "@/lib/server/accounts";
import { seedWorkspace } from "@/lib/server/seed";
import { getPrefs } from "@/lib/server/appearance";
import { requireMe } from "@/lib/server/session";
import { notify } from "@/lib/activity";

const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").slice(0, max);

async function setCookie(userId: string) {
  run("UPDATE accounts SET last_login_at = ? WHERE user_id = ?", now(), userId);
  const v = get<{ session_v: number }>("SELECT session_v FROM accounts WHERE user_id = ?", userId)!.session_v;
  (await cookies()).set(COOKIE, sign(userId, v), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 60 });
}

function checkNew(loginId: string, pw: string, again: string, exceptUser?: string) {
  const p = loginIdProblem(loginId) ?? passwordProblem(pw, loginId);
  if (p) throw new Error(p);
  if (pw !== again) throw new Error("The two passwords don't match");
  if (loginIdTaken(loginId, exceptUser)) throw new Error("That ID is already taken. Pick another one.");
}

async function signIn__impl(fd: FormData) {
  const loginId = cleanLoginId(fd.get("login_id")).slice(0, 60);
  const pw = str(fd, "password");
  const next = str(fd, "next", 500);
  if (!loginId || !pw) throw new Error("Enter your ID and password");
  checkThrottle(loginId);
  const a = get<{ user_id: string; pass: string | null; active: number; must_change: number }>(
    "SELECT a.user_id, a.pass, a.must_change, u.active FROM accounts a JOIN users u ON u.id = a.user_id WHERE a.login_id = ?", loginId);
  if (!a || !checkPassword(pw, a.pass)) {
    const req = get<{ pass: string }>("SELECT pass FROM signup_requests WHERE login_id = ?", loginId);
    if (req && checkPassword(pw, req.pass)) throw new Error("Your account is waiting for the admin to accept it");
    wrongTry(loginId);
    throw new Error("Wrong ID or password");
  }
  if (!a.active) throw new Error("This account is switched off. Ask the admin.");
  clearTries(loginId);
  await setCookie(a.user_id);
  if (a.must_change) redirect("/password");
  redirect(/^\/(?![/\\])/.test(next) && next !== "/" ? next : getPrefs(a.user_id).landing);
}

/** Anyone can ask for an account; it does nothing until an admin accepts it. */
async function requestAccount__impl(fd: FormData) {
  if (getSetting("allow_self_signup", "1") !== "1") throw new Error("New accounts are made by the admin. Ask them for an ID.");
  if (needsSetup()) throw new Error("Folio isn't set up yet");
  const name = str(fd, "name", 60).trim();
  const loginId = cleanLoginId(fd.get("login_id"));
  if (!name) throw new Error("Enter your name");
  checkNew(loginId, str(fd, "password"), str(fd, "again"));
  if ((get<{ n: number }>("SELECT count(*) AS n FROM signup_requests")?.n ?? 0) >= 50) throw new Error("Too many accounts are waiting. Ask the admin to clear the list.");
  run("INSERT INTO signup_requests (id, name, login_id, pass, created_at) VALUES (?,?,?,?,?)", uid(), name, loginId, hashPassword(str(fd, "password")), now());
  const admins = all<{ id: string }>("SELECT id FROM users WHERE is_admin = 1 AND active = 1").map((u) => u.id);
  notify(admins, null, { kind: "account", targetType: "admin", title: `${name} asked for a Folio account`, body: `ID: ${loginId}. Accept or decline it in Admin → People.` });
  return true;
}

/** First-time setup: sets the admin's ID and password, using the code from the server machine. */
async function setupAdmin__impl(fd: FormData) {
  if (!needsSetup()) throw new Error("Folio is already set up. Reload the page and sign in.");
  checkThrottle("*setup");
  if (str(fd, "code").trim().toUpperCase() !== setupCode()) { wrongTry("*setup"); throw new Error("That setup code isn't right"); }
  const userId = str(fd, "user_id");
  const loginId = cleanLoginId(fd.get("login_id"));
  const pw = str(fd, "password");
  checkNew(loginId, pw, str(fd, "again"), userId || undefined);
  let id = userId;
  if (userId) {
    if (!get("SELECT 1 FROM users WHERE id = ? AND active = 1 AND is_admin = 1", userId)) throw new Error("Pick an admin from the list");
    setAccount(userId, { loginId, pass: hashPassword(pw), mustChange: false });
  } else {
    if (get("SELECT 1 FROM users WHERE is_admin = 1 AND active = 1")) throw new Error("Pick an admin from the list");
    const name = str(fd, "name", 60).trim();
    if (!name) throw new Error("Enter your name");
    id = tx(() => createPerson({ name, loginId, pass: hashPassword(pw), admin: true }));
    if ((get<{ n: number }>("SELECT count(*) AS n FROM users")?.n ?? 0) === 1) seedWorkspace(id);
  }
  clearSetupCode();
  await setCookie(id);
  redirect("/");
}

async function changePassword__impl(fd: FormData) {
  const me = await requireMe();
  const a = get<{ pass: string; login_id: string }>("SELECT pass, login_id FROM accounts WHERE user_id = ?", me.id)!;
  checkThrottle(a.login_id);
  if (!checkPassword(str(fd, "current"), a.pass)) { wrongTry(a.login_id); throw new Error("Your current password isn't right"); }
  const pw = str(fd, "password");
  const p = passwordProblem(pw, a.login_id);
  if (p) throw new Error(p);
  if (pw !== str(fd, "again")) throw new Error("The two new passwords don't match");
  if (checkPassword(pw, a.pass)) throw new Error("Pick a password that's different from the current one");
  setAccount(me.id, { loginId: a.login_id, pass: hashPassword(pw), mustChange: false });
  await setCookie(me.id); // other devices are signed out, this one stays
  redirect("/");
}

async function logout__impl() {
  (await cookies()).delete(COOKIE);
  redirect("/login");
}

export const signIn = safe(signIn__impl);
export const requestAccount = safe(requestAccount__impl);
export const setupAdmin = safe(setupAdmin__impl);
export const changePassword = safe(changePassword__impl);
export const logout = safe(logout__impl);
