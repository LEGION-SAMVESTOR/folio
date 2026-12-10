import { requireMe } from "@/lib/server/session";
import { favorites, listClients, listUsers, sidebarPages, unreadCount } from "@/lib/server/queries";
import { getSetting } from "@/lib/db";
import { TIMEZONE } from "@/lib/config";
import { SessionProvider } from "@/components/session";
import { Sidebar } from "@/components/shell/Sidebar";
import { QuickFind } from "@/components/shell/QuickFind";
import { StatusChangeProvider } from "@/components/worklog/StatusChange";
import { CheckinBackup } from "@/components/shell/CheckinBackup";
import { codeOrder, conversionsOn, enabledTeams, loadStatuses, timeTrackingOn } from "@/lib/server/workconf";
import { getPrefs } from "@/lib/server/appearance";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const users = listUsers(true);
  const clients = listClients().map(({ id, name, color, status, code, kind, sort_order, logo }) => ({ id, name, color, status, code, kind, sort_order, logo }));
  const prefs = getPrefs(me.id);
  const work = { statuses: loadStatuses(), timeTracking: timeTrackingOn(), codeOrder: codeOrder(), teams: enabledTeams(), conversions: conversionsOn() };
  return (
    <SessionProvider me={me} users={users} clients={clients} tz={TIMEZONE} work={work}>
      <StatusChangeProvider>
      <div className="flex h-full overflow-hidden">
        <Sidebar
          pages={sidebarPages(me)}
          favorites={favorites(me.id)}
          unread={unreadCount(me.id)}
          workspace={getSetting("workspace_name", "Folio")}
          sections={prefs.sidebar.sections}
        />
        <main className="relative min-w-0 flex-1 overflow-y-auto">{children}</main>
      </div>
      <QuickFind />
      <CheckinBackup />
      </StatusChangeProvider>
    </SessionProvider>
  );
}
