"use client";
import { useEffect } from "react";

export function reportClientError(e: unknown) {
  const err = e as { message?: string; stack?: string; digest?: string } | undefined;
  fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
    body: JSON.stringify({ message: err?.message ?? String(e), stack: err?.stack, digest: err?.digest, path: location.pathname }) }).catch(() => {});
}

/** Says "still here" once a minute, and reports faults that don't break the whole page. */
export function Heartbeat() {
  useEffect(() => {
    const ping = () => { if (document.visibilityState === "visible") fetch("/api/ping", { method: "POST" }).catch(() => {}); };
    ping();
    const id = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    let left = 5;
    // a lost connection and the browser's own layout notices aren't faults in Folio
    const noise = /failed to fetch|networkerror|load failed|abort|resizeobserver/i;
    const report = (e: unknown) => { const m = (e as Error)?.message ?? ""; if (m && !noise.test(m) && left-- > 0) reportClientError(e); };
    const onError = (e: ErrorEvent) => report(e.error);
    const onReject = (e: PromiseRejectionEvent) => report(e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", ping); window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onReject); };
  }, []);
  return null;
}
