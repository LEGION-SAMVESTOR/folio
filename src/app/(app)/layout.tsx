import { requireMe } from "@/lib/server/session";
import { favorites, listClients, listUsers, sidebarPages, unreadCount } from "@/lib/server/queries";
import { redirect } from "next/navigation";
import { all, get, getSetting } from "@/lib/db";
import type { SavedView } from "@/lib/savedviews";
import { pendingCount } from "@/lib/server/accounts";
import { TIMEZONE } from "@/lib/config";
import { SessionProvider } from "@/components/session";
import { Sidebar } from "@/components/shell/Sidebar";
import { PageStage } from "@/components/shell/PageStage";
import { QuickFind } from "@/components/shell/QuickFind";
import { StatusChangeProvider } from "@/components/worklog/StatusChange";
import { TaskPanel, TaskPanelProvider } from "@/components/worklog/TaskPanel";
import { MobileBar } from "@/components/shell/MobileBar";
import { ReviewPrompt } from "@/components/worklog/Review";
import { reviewConfig } from "@/lib/server/review";
import { KeyTips } from "@/components/shell/KeyTips";
import { Heartbeat } from "@/components/shell/Heartbeat";
import { CheckinBackup } from "@/components/shell/CheckinBackup";
import { taskFields } from "@/lib/server/taskfields";
import { allTeams, codeOrder, conversionsOn, enabledTeams, loadStatuses, timeTrackingOn } from "@/lib/server/workconf";
import { getPrefs } from "@/lib/server/appearance";
import { latestChange } from "@/lib/changes";
import { UndoProvider } from "@/components/history/Undo";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  if (get("SELECT 1 FROM accounts WHERE user_id = ? AND must_change = 1", me.id)) redirect("/password");
  const users = listUsers(true);
  const clients = listClients().map(({ id, name, color, status, code, kind, sort_order, logo }) => ({ id, name, color, status, code, kind, sort_order, logo }));
  const prefs = getPrefs(me.id);
  const work = { statuses: loadStatuses(), timeTracking: timeTrackingOn(), codeOrder: codeOrder(), teams: enabledTeams(), allTeams: allTeams(), conversions: conversionsOn(), fields: taskFields(),
    views: all<SavedView>("SELECT id, name, href FROM saved_views WHERE created_by = ? ORDER BY position", me.id) };
  const review = reviewConfig();
  return (
    <SessionProvider me={me} users={users} clients={clients} tz={TIMEZONE} work={work}>
      <UndoProvider last={latestChange(me.id)}>
      <StatusChangeProvider>
      <TaskPanelProvider stamp={Date.now()}>
      <div className="flex h-dvh flex-col overflow-hidden">
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          pages={sidebarPages(me)}
          favorites={favorites(me.id)}
          unread={unreadCount(me.id)}
          requests={me.is_admin ? pendingCount() : 0}
          workspace={getSetting("workspace_name", "Folio")}
          sections={prefs.sidebar.sections}
        />
        <main className="app-main relative min-w-0 flex-1 overflow-y-auto"><PageStage>{children}</PageStage></main>
        <TaskPanel />
      </div>
      <MobileBar unread={unreadCount(me.id)} />
      </div>
      <ReviewPrompt config={review} />
      <QuickFind />
      <CheckinBackup />
      <Heartbeat />
      <KeyTips />
      </TaskPanelProvider>
      </StatusChangeProvider>
      </UndoProvider>
    </SessionProvider>
  );
}
