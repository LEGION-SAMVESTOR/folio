// Folio service worker. Network-first; keeps the app shell for brief outages and, when the office server
// can't be reached, shows /offline.html with the check-ins this browser saved last (see CheckinBackup).
const CACHE = "folio-v4";
const OFFLINE = "/offline.html";
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))));
});
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
const offlinePage = () => caches.match(OFFLINE).then((r) => r || new Response(
  "<!doctype html><meta charset=utf-8><meta http-equiv=refresh content=5><body style=\"font:15px system-ui;padding:40px;background:#14161b;color:#ddd\">Folio is offline — the office server can't be reached. Retrying every 5 seconds…",
  { status: 503, headers: { "content-type": "text/html; charset=utf-8" } }));
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (url.pathname === OFFLINE) { e.respondWith(caches.match(OFFLINE).then((r) => r || fetch(req))); return; }
  e.respondWith(
    fetch(req).then((res) => {
      // a page that the server couldn't produce (restarting / crashed) → the saved check-ins
      if (req.mode === "navigate" && res.status >= 502) return offlinePage();
      if (res.ok && (req.destination === "script" || req.destination === "style" || req.destination === "font")) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => req.mode === "navigate" ? offlinePage() : caches.match(req).then((r) => r || Response.error())),
  );
});
