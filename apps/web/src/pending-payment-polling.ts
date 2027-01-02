import type { CheckoutPolling } from "@acme/config";

/** A monotonic elapsed time decides only whether another automatic check fits before the cutoff. */
export function pendingPaymentDelay(
  settings: CheckoutPolling,
  attempt: number,
  elapsedMs: number,
): number | false {
  const delay = Math.min(settings.initialDelayMs * settings.delayMultiplier ** attempt, settings.maxDelayMs);
  return elapsedMs + delay < settings.stopAfterMs ? delay : false;
}
