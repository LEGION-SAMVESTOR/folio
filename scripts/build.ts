// Builds the fast version of Folio beside the one that's running, then switches to it.
// There are two build folders that take turns, so nobody sees a half-finished build.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const POINTER = ".next-live";
const live = fs.existsSync(POINTER) ? fs.readFileSync(POINTER, "utf8").trim() : "";
const slot = live === ".next-a" ? ".next-b" : ".next-a";
fs.rmSync(slot, { recursive: true, force: true });
const { FOLIO_DEV: _dev, ...env } = process.env;
const r = spawnSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], { stdio: ["ignore", "inherit", "inherit"], env: { ...env, NODE_ENV: "production", NEXT_DIST_DIR: slot } as NodeJS.ProcessEnv });
if (r.status !== 0) { console.error("\n  The build failed, so Folio keeps running the version it had.\n"); process.exit(r.status ?? 1); }
fs.writeFileSync(POINTER, slot);
// a server started with `npm start` notices this and restarts on the new version
if (!process.argv.includes("--no-restart")) fs.utimesSync("server.ts", new Date(), new Date());
