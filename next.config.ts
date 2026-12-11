import os from "node:os";
import type { NextConfig } from "next";

// every address this machine answers on, so other PCs and phones work while running in dev mode too
const addresses = Object.values(os.networkInterfaces()).flat().flatMap((i) => (i?.family === "IPv4" ? [i.address] : []));

const nextConfig: NextConfig = {
  // a second copy (tests) can build elsewhere so it does not disturb the running one
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@hocuspocus/server", "yjs", "@blocknote/server-util"],
  allowedDevOrigins: ["127.0.0.1", os.hostname(), os.hostname().toLowerCase(), ...addresses],
  turbopack: { root: process.cwd() },
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
};

export default nextConfig;
