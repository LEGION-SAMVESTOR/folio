"use client";
import { useEffect, useState } from "react";
import { Home, RotateCcw, RefreshCw } from "lucide-react";
import { reportClientError } from "./Heartbeat";

/** Shown instead of a page that broke. The admin sees the details on the Health page. */
export function ErrorScreen({ error, retry }: { error: unknown; retry?: () => void }) {
  const err = error as { message?: string; digest?: string; name?: string } | undefined;
  // after Folio is updated, pages opened before it look for files that are gone
  const updated = err?.name === "ChunkLoadError" || /loading chunk|dynamically imported module|failed to find server action/i.test(err?.message ?? "");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!updated) reportClientError(error);
    fetch("/api/ping", { method: "POST" }).then(() => setOffline(false), () => setOffline(true));
  }, [error, updated]);
  const reload = () => location.reload();
  const title = offline ? "Folio can't be reached" : updated ? "Folio has been updated" : "This page didn't load";
  const text = offline ? "The server isn't answering. Check your connection, then try again."
    : updated ? "Reload to get the latest version. Nothing you saved is lost."
    : "Something went wrong. What you saved is safe, and the problem has been reported to your admin.";
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center" role="alert">
      <div className="text-[64px] font-semibold leading-none text-[var(--border-strong)] font-display" aria-hidden>{offline ? "…" : "!"}</div>
      <h1 className="page-title text-[24px] font-semibold">{title}</h1>
      <p className="max-w-[420px] text-muted">{text}</p>
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={updated || offline || !retry ? reload : retry}>{updated ? <RefreshCw size={14} /> : <RotateCcw size={14} />}{updated ? "Reload" : "Try again"}</button>
        {/* a full load, so a broken page can't carry its fault along */}
        <a className="btn btn-outline" href="/"><Home size={14} />Go to Home</a>
      </div>
      {err?.digest && <p className="text-xs text-faint">Reference {err.digest}</p>}
    </div>
  );
}
