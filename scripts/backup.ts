// Manual backup from the command line: npm run backup
// (Folio also backs up automatically every hour and every day while it is running.)
import "../src/lib/load-env";
import { makeBackup } from "../src/lib/backup";

const file = makeBackup("manual");
console.log(`Backup written: ${file}`);
