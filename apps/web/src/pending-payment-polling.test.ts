import { expect, test } from "vitest";
import { pendingPaymentDelay } from "./pending-payment-polling.ts";

const settings = { initialDelayMs: 3_000, delayMultiplier: 2, maxDelayMs: 30_000, stopAfterMs: 120_000 };

test("payment checks grow from three seconds and stop at two minutes without declaring failure", () => {
  expect(pendingPaymentDelay(settings, 0, 0)).toBe(3_000);
  expect(pendingPaymentDelay(settings, 1, 3_000)).toBe(6_000);
  expect(pendingPaymentDelay(settings, 4, 45_000)).toBe(30_000);
  expect(pendingPaymentDelay(settings, 5, 119_000)).toBe(false);
  expect(pendingPaymentDelay(settings, 6, 120_000)).toBe(false);
  expect(pendingPaymentDelay({ ...settings, initialDelayMs: 5_000 }, 0, 0)).toBe(5_000);
});
