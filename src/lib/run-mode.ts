// Decides, before anything else loads, whether this is the fast office version or the developer one (npm run dev).
import { spawnSync } from "node:child_process";
import fs from "node:fs";

if (process.env.FOLIO_DEV !== "1") {
  (process.env as Record<string, string>).NODE_ENV = "production";
  if (!process.env.NEXT_DIST_DIR) {
    const read = () => { try { const s = fs.readFileSync(".next-live", "utf8").trim(); return fs.existsSync(`${s}/BUILD_ID`) ? s : ""; } catch { return ""; } };
    let slot = read();
    if (!slot) {
      console.log("\n  Preparing Folio for the first time. This takes about a minute…\n");
      spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/build.ts", "--no-restart"], { stdio: ["ignore", "inherit", "inherit"] });
      slot = read();
      if (!slot) process.exit(1);
    }
    process.env.NEXT_DIST_DIR = slot;
  }
}
