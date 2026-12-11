/** Pages that fail on the server are written down for Admin → Health. */
export function onRequestError(e: unknown, request: { path: string; method: string }) {
  (globalThis as { __folioReport?: (s: string, e: unknown, d?: string) => void }).__folioReport?.("page", e, `${request.method} ${request.path.split("?")[0]}`);
}
