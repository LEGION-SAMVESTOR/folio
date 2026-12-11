// Makes (or resets) the admin's login. Run on the server: npm run reset-admin
// The temporary password goes into data/admin-login.txt, not on screen. Signing in with it asks for a new one.
import "../src/lib/load-env";
import fs from "node:fs";
import { get } from "../src/lib/db";
import { cleanLoginId, hashPassword, tempPassword } from "../src/lib/password";
import { ADMIN_LOGIN_FILE, clearSetupCode, loginIdTaken, mainAdmin, setAccount } from "../src/lib/server/accounts";

const admin = mainAdmin();
if (!admin) {
  console.log("There is no admin yet. Open Folio and use the Set up sign-in screen.");
  process.exit(1);
}
let loginId = get<{ login_id: string }>("SELECT login_id FROM accounts WHERE user_id = ?", admin.id)?.login_id;
if (!loginId) {
  const base = cleanLoginId(admin.name).split(/\s+/)[0].replace(/[^a-z0-9]/g, "");
  loginId = base.length >= 2 && !loginIdTaken(base, admin.id) ? base : "admin";
  if (loginIdTaken(loginId, admin.id)) { console.log("The ID \"admin\" is already taken."); process.exit(1); }
}
const password = tempPassword();
fs.writeFileSync(ADMIN_LOGIN_FILE, `Folio admin login\r\n\r\nID: ${loginId}\r\nTemporary password: ${password}\r\n\r\nFolio asks for your own password when you sign in, then deletes this file.\r\n`, { mode: 0o600 });
setAccount(admin.id, { loginId, pass: hashPassword(password), mustChange: true });
clearSetupCode();
console.log(`Login ready for ${admin.name}. The ID and temporary password are in ${ADMIN_LOGIN_FILE}`);
