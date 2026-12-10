import "server-only";
import type { blockNoteHelpers } from "../blocknote-node";

export function bn(): typeof blockNoteHelpers {
  const h = (globalThis as any).__folioBN;
  if (!h) throw new Error("Folio must be started with `npm run dev` or `npm start` (server.ts)");
  return h;
}
