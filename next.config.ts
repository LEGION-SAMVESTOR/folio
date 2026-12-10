import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@hocuspocus/server", "yjs", "@blocknote/server-util"],
  allowedDevOrigins: ["*"],
  turbopack: { root: process.cwd() },
  experimental: { serverActions: { bodySizeLimit: "25mb" } },
};

export default nextConfig;
