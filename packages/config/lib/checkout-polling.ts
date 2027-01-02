import { z } from "zod";

/** Published timing for following an unresolved payment. The cutoff stops checks, never the payment. */
export const checkoutPollingSchema = z.strictObject({
  initialDelayMs: z.int().min(1_000).max(30_000),
  delayMultiplier: z.number().min(1.1).max(4),
  maxDelayMs: z.int().min(1_000).max(60_000),
  stopAfterMs: z.int().min(1_000).max(600_000),
});
export type CheckoutPolling = z.infer<typeof checkoutPollingSchema>;
export const defaultCheckoutPolling: CheckoutPolling = {
  initialDelayMs: 3_000,
  delayMultiplier: 2,
  maxDelayMs: 30_000,
  stopAfterMs: 120_000,
};
