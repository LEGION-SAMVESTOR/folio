// Locked out? Run on the server: npm run reset-admin
// Clears every admin's password. The login screen then asks for a new one, using the code printed here.
import "../src/lib/load-env";
import { run } from "../src/lib/db";
import { setupCode } from "../src/lib/server/accounts";

run("UPDATE accounts SET pass = NULL, session_v = session_v + 1 WHERE user_id IN (SELECT id FROM users WHERE is_admin = 1)");
console.log(`Admin passwords cleared. Open Folio and use this setup code: ${setupCode()}`);
