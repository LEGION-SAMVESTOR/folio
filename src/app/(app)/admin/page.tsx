import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { Settings } from "lucide-react";
import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { requireMe } from "@/lib/server/session";
import { all, getSetting } from "@/lib/db";
import { listBackups } from "@/lib/backup";
import { DB_FILE, TIMEZONE, UPLOAD_DIR } from "@/lib/config";
import { accountList, signupRequests } from "@/lib/server/accounts";
import { reviewConfig } from "@/lib/server/review";
import { listUsers } from "@/lib/server/queries";
import { PageShell } from "@/components/shell/PageShell";
import { AdminPanel } from "./AdminPanel";
import { healthReport } from "@/lib/health";
import { taskFields } from "@/lib/server/taskfields";
import { automations } from "@/lib/server/automations";
import { todayKey } from "@/lib/time";
import { allTeams, checkinFormat, codeOrder, loadStatuses, timeTrackingOn, checkinBullet, enabledTeams, conversionsOn } from "@/lib/server/workconf";

export const metadata = { title: "Admin" };

function dirSize(dir: string): number {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).reduce((s, d) => s + (d.isDirectory() ? dirSize(path.join(dir, d.name)) : fs.statSync(path.join(dir, d.name)).size), 0);
  } catch { return 0; }
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  if (!(await requireMe()).is_admin) redirect("/");
  const port = process.env.PORT || "3300";
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => `http://${i!.address}:${port}`);
  const qrs = await Promise.all(ips.map((u) => QRCode.toDataURL(u, { margin: 1, width: 180 })));
  const dbSize = (() => { try { return fs.statSync(DB_FILE).size; } catch { return 0; } })();
  return (
    <PageShell title="Admin" icon={<Settings size={28} />} subtitle="People, workspace settings, announcements, backups and integrations">
      <AdminPanel
        tab={(await searchParams).tab}
        health={healthReport()} fields={taskFields(true)} automations={automations()} format={checkinFormat()} today={todayKey(TIMEZONE)}
        work={{ statuses: loadStatuses(), codeOrder: codeOrder(), timeTracking: timeTrackingOn(), bullet: checkinBullet(), teams: enabledTeams(), allTeams: allTeams(), conversions: conversionsOn(), review: reviewConfig(),
          workspaces: all("SELECT id, name, code, color, sort_order, status FROM clients WHERE kind = 'internal' ORDER BY sort_order"),
          clientCodes: all<{ code: string }>("SELECT code FROM clients WHERE kind = 'client' AND code IS NOT NULL AND code != '' ORDER BY code").map((r) => r.code) }}
        users={listUsers(true)}
        accounts={accountList()}
        requests={signupRequests()}
        settings={{ workspace_name: getSetting("workspace_name", "Folio"), allow_self_signup: getSetting("allow_self_signup", "1") }}
        announcements={all("SELECT * FROM announcements ORDER BY created_at DESC LIMIT 50")}
        backups={listBackups()}
        backupExtra={process.env.BACKUP_EXTRA_DIR || ""}
        webhooks={all("SELECT * FROM webhooks ORDER BY created_at DESC")}
        tokens={all("SELECT id, name, user_id, created_at, last_used_at FROM api_tokens ORDER BY created_at DESC")}
        lan={ips.map((u, i) => ({ url: u, qr: qrs[i] }))}
        storage={{ db: dbSize, uploads: dirSize(UPLOAD_DIR) }}
        stats={all<{ k: string; n: number }>(`SELECT 'pages' AS k, count(*) AS n FROM pages WHERE trashed_at IS NULL UNION ALL SELECT 'tasks', count(*) FROM tasks WHERE deleted_at IS NULL UNION ALL SELECT 'entries', count(*) FROM entries WHERE deleted_at IS NULL UNION ALL SELECT 'clients', count(*) FROM clients`)}
      />
    </PageShell>
  );
}
