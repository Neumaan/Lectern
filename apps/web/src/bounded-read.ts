import { queryOptions, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";

/** `limitsFor("workspaceAccess").shellDeadlineMs` of the deployment, passed in by the build. */
declare const __SHELL_DEADLINE_MS__: number;

class ShellDeadlineError extends Error {
  override readonly name = "ShellDeadlineError";
}

/** Rejects a read that has not answered within `deadlineMs`, and cancels it. */
async function withinDeadline<T>(
  read: (signal: AbortSignal) => Promise<T>,
  signal: AbortSignal,
  deadlineMs: number,
  what: string,
) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal.addEventListener("abort", cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new ShellDeadlineError(`the published ${what} did not arrive within ${deadlineMs} ms`);
      controller.abort(error);
      reject(error);
    }, deadlineMs);
  });
  try {
    return await Promise.race([read(controller.signal), late]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

/**
 * A read the page waits on for at most the deployment's shell deadline. It runs even while the browser reports
 * itself offline: a paused read would never start its deadline, and the page would wait on it forever.
 */
export function boundedRead<T>(queryKey: QueryKey, read: (signal: AbortSignal) => Promise<T>, what: string) {
  return queryOptions({
    queryKey,
    networkMode: "always",
    queryFn: ({ signal }) => withinDeadline(read, signal, __SHELL_DEADLINE_MS__, what),
  });
}

function fallbackReason(error: unknown) {
  return error instanceof ShellDeadlineError ? error.message : `the published value is unavailable`;
}

/** Browser code has no `@acme/logger`, which is Node-only, so a fallback goes to the page's error reporting. */
export function reportFallback(message: string) {
  reportError(new Error(message));
}

/** Reports each read that fell back to its default, so a missed deadline or failed read is never silent. */
export function useFallbackReport(what: string, error: unknown) {
  useEffect(() => {
    if (error !== null && error !== undefined)
      reportFallback(`The page uses the default ${what}: ${fallbackReason(error)}.`);
  }, [what, error]);
}
