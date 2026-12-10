import { SlidersHorizontal } from "lucide-react";
import { requireMe } from "@/lib/server/session";
import { getSetting } from "@/lib/db";
import { getPrefs, listThemes, officeCss, officeDefault } from "@/lib/server/appearance";
import { PageShell } from "@/components/shell/PageShell";
import { AppearanceSettings } from "@/components/appearance/AppearanceSettings";

export const metadata = { title: "Appearance" };

export default async function SettingsPage() {
  const me = await requireMe();
  return (
    <PageShell wide title={<span className="page-title">Appearance</span>} icon={<SlidersHorizontal size={26} />}
      subtitle="Make Folio yours. Everything here is saved to your account and only changes how Folio looks for you.">
      <AppearanceSettings
        initial={getPrefs(me.id)}
        officeDefault={officeDefault()}
        themes={listThemes(me.id)}
        isAdmin={!!me.is_admin}
        officeCss={me.is_admin ? officeCss() : ""}
        hasOfficeDefault={!!getSetting("appearance_default", "")}
      />
    </PageShell>
  );
}
