// What you see while Folio itself is starting. Sent with the first bytes of the page, drawn with CSS only, and
// lifted the moment the app is running (AppearanceRuntime sets data-booted on <html>). It never holds the app back.
import type { Prefs } from "@/lib/appearance";

export function BootScreen({ prefs }: { prefs: Prefs }) {
  const kind = prefs.style === "cartoon" ? "cartoon" : prefs.background.kind === "stars" ? "stars" : "plain";
  return (
    <>
      <div id="folio-boot" data-kind={kind} className="no-print" role="status" aria-label="Opening Folio">
        {kind === "cartoon" && (
          <div className="boot-paper"><b>Folio</b><span className="boot-dots"><i /><i /><i /></span></div>
        )}
        {kind === "stars" && (
          <>
            <span className="boot-sky" aria-hidden><i /><i /><i /></span>
            <div className="boot-word"><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M12 1.5l2.4 8.1 8.1 2.4-8.1 2.4L12 22.5l-2.4-8.1L1.5 12l8.1-2.4z" fill="currentColor" /></svg><b>Folio</b></div>
          </>
        )}
        {kind === "plain" && (
          <div className="boot-word"><b>Folio</b><svg className="boot-ink" width="84" height="10" viewBox="0 0 84 10" fill="none" aria-hidden><path d="M2 6.5C14 2 22 2 32 5.5S52 9 62 5s14-3 20-1" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" pathLength="1" /></svg></div>
        )}
      </div>
      <noscript><style>{"#folio-boot{display:none!important}"}</style></noscript>
    </>
  );
}
