import { expect, test } from "vitest";
import { checkoutPollingSchema, defaultCheckoutPolling } from "../../index.ts";

test("defaultCheckoutPolling parses cleanly with the published timing values", () => {
  expect(checkoutPollingSchema.parse(defaultCheckoutPolling)).toEqual({
    initialDelayMs: 3_000,
    delayMultiplier: 2,
    maxDelayMs: 30_000,
    stopAfterMs: 120_000,
  });
});

test("checkoutPollingSchema accepts inclusive minimum and maximum boundary values", () => {
  const min = { initialDelayMs: 1_000, delayMultiplier: 1.1, maxDelayMs: 1_000, stopAfterMs: 1_000 };
  const max = { initialDelayMs: 30_000, delayMultiplier: 4, maxDelayMs: 60_000, stopAfterMs: 600_000 };
  expect(checkoutPollingSchema.parse(min)).toEqual(min);
  expect(checkoutPollingSchema.parse(max)).toEqual(max);
});

test("checkoutPollingSchema rejects out-of-range, non-integer, and unknown fields", () => {
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, initialDelayMs: 999 }).success).toBe(false);
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, initialDelayMs: 30_001 }).success).toBe(
    false,
  );
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, initialDelayMs: 1_500.5 }).success).toBe(
    false,
  );
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, delayMultiplier: 1.09 }).success).toBe(
    false,
  );
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, delayMultiplier: 4.01 }).success).toBe(
    false,
  );
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, maxDelayMs: 60_001 }).success).toBe(false);
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, stopAfterMs: 600_001 }).success).toBe(false);
  expect(checkoutPollingSchema.safeParse({ ...defaultCheckoutPolling, extra: true }).success).toBe(false);
});
