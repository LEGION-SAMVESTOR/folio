import path from "node:path";
import os from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: { DATA_DIR: path.join(os.tmpdir(), `folio-test-${process.pid}`), APP_TIMEZONE: "Asia/Kolkata" },
    pool: "forks",
  },
});
