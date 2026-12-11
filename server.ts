import "./src/lib/load-env";
import "./src/lib/run-mode";
import http from "node:http";
import os from "node:os";
import next from "next";
import { createCollabServer } from "./src/lib/collab/hocuspocus";
import { startJobs } from "./src/lib/jobs";
import { reportProblem } from "./src/lib/health";
import "./src/lib/blocknote-node";

process.on("uncaughtExceptionMonitor", (e) => reportProblem("server", e));

const port = Number(process.env.PORT || 3300);
const dev = process.env.NODE_ENV !== "production";
const app = next({ dev, hostname: "0.0.0.0", port });
const handle = app.getRequestHandler();

await app.prepare();
const collab = createCollabServer();
const crossws = (collab as any).crossws as { handleUpgrade: (req: http.IncomingMessage, socket: any, head: Buffer) => void };
const nextUpgrade = (app as any).getUpgradeHandler?.();

const server = http.createServer((req, res) => handle(req, res));
server.on("upgrade", (req, socket, head) => {
  if (req.url?.startsWith("/collab")) crossws.handleUpgrade(req, socket, head);
  else if (nextUpgrade) nextUpgrade(req, socket, head);
  else socket.destroy();
});

// no address given: answers on IPv4 and IPv6, so "localhost" connects at once instead of trying the wrong one first
server.listen(port, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i!.address);
  console.log(`\n  Folio is running${dev ? " (dev)" : ""}`);
  console.log(`  This PC:      http://localhost:${port}`);
  for (const ip of ips) console.log(`  Office LAN:   http://${ip}:${port}`);
  console.log("");
  startJobs();
});

const shutdown = async () => {
  collab.hocuspocus.flushPendingStores();
  await new Promise((r) => setTimeout(r, 500));
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
