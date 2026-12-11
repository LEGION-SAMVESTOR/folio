import { safe } from "./safe-action";
import { inGroup } from "./changes";

/** Like safe(), and everything the action changes is remembered as one step that can be undone together. */
export function undoable<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return safe((...args: A) => inGroup(() => fn(...args)));
}
