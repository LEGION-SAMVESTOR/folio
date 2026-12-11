import "./globals.css";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/source-serif-4";
import "@fontsource-variable/lora";
import "@fontsource-variable/fredoka";
import "@fontsource/luckiest-guy";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans/700.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@/components/appearance/appearance.css";
import "@/components/appearance/cartoon.css";
import "@/components/appearance/motion.css";
import "@/components/appearance/boot.css";
import type { Metadata, Viewport } from "next";
import { ToastProvider } from "@/components/ui";
import { getMe } from "@/lib/server/session";
import { getPrefs, officeCss } from "@/lib/server/appearance";
import { cleanCss, prefsToCss, prefsToDataAttrs, resolvePalette } from "@/lib/appearance";
import { Tooltips } from "@/components/shell/Tooltips";
import { BootScreen } from "@/components/appearance/BootScreen";
import { AppearanceRuntime } from "@/components/appearance/AppearanceRuntime";

export const metadata: Metadata = {
  title: { default: "Folio", template: "%s · Folio" },
  description: "Office workspace",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export async function generateViewport(): Promise<Viewport> {
  const me = await getMe();
  const prefs = getPrefs(me?.id);
  return {
    themeColor: [
      { media: "(prefers-color-scheme: light)", color: resolvePalette(prefs, prefs.theme.mode === "dark" ? "dark" : "light").bg },
      { media: "(prefers-color-scheme: dark)", color: resolvePalette(prefs, prefs.theme.mode === "light" ? "light" : "dark").bg },
    ],
  };
}

// Runs before paint. Only "system" needs the browser to decide light vs dark; explicit modes are
// rendered server-side. ?safe=1 switches off every custom-CSS tag so a broken stylesheet can be fixed.
const bootScript = `(function(){try{var h=document.documentElement;if(h.dataset.mode==='system'){h.classList.toggle('dark',matchMedia('(prefers-color-scheme: dark)').matches);}if(/[?&]safe=1(&|$)/.test(location.search)){document.querySelectorAll('style[data-custom-css]').forEach(function(s){s.media='not all';});}}catch(e){}})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const me = await getMe();
  const prefs = getPrefs(me?.id);
  const office = officeCss();
  const attrs = prefsToDataAttrs(prefs);
  const mode = prefs.theme.mode;
  return (
    <html lang="en" suppressHydrationWarning className={mode === "dark" ? "dark" : undefined} {...attrs}>
      <head>
        <style id="folio-appearance" dangerouslySetInnerHTML={{ __html: prefsToCss(prefs) }} />
        <style id="folio-office-css" data-custom-css="office" dangerouslySetInnerHTML={{ __html: office }} />
        <style id="folio-custom-css" data-custom-css="personal" dangerouslySetInnerHTML={{ __html: cleanCss(prefs.customCss) }} />
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body>
        <BootScreen prefs={prefs} />
        <AppearanceRuntime prefs={prefs} officeCss={office} />
        <ToastProvider>{children}</ToastProvider>
        <Tooltips />
      </body>
    </html>
  );
}
