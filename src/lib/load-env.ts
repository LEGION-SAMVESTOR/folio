import fs from "node:fs";
if (fs.existsSync(".env")) {
  try { process.loadEnvFile(".env"); } catch { /* ignore */ }
}
