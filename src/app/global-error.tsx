"use client";
// The last resort, when even the page frame can't be drawn: it can't rely on Folio's styles or theme.
export default function GlobalError({ retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui, sans-serif", background: "Canvas", color: "CanvasText", colorScheme: "light dark" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 24 }}>Folio couldn&apos;t open</h1>
          <p>What you saved is safe. Try again, and tell your admin if it keeps happening.</p>
          <button style={{ font: "inherit", padding: "8px 18px", cursor: "pointer" }} onClick={() => { (retry ?? reset)?.(); location.reload(); }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
