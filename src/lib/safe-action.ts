import { unstable_rethrow } from "next/navigation";

/** Error marker returned (not thrown) from server actions so the message survives production builds. */
export type ActionError = { __folioError: string };

export function isActionError(v: unknown): v is ActionError {
  return !!v && typeof v === "object" && "__folioError" in (v as object);
}

/**
 * Wraps a server action. Next.js hides thrown error messages in production, so expected failures
 * ("View only", "Name required"…) are returned as a marker that useAction() turns into a toast.
 * Redirects and other Next.js control-flow errors are re-thrown untouched.
 */
export function safe<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (e) {
      unstable_rethrow(e);
      console.error(e);
      return { __folioError: (e as Error)?.message || "Something went wrong" } as unknown as R;
    }
  };
}
