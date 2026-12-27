import { afterEach, expect, test } from "vitest";
import { createAbortTimeoutRecorder } from "./abort-timeouts.ts";

const recorder = createAbortTimeoutRecorder();
afterEach(() => recorder.restore());

test("records requested deadlines, aborts their signals on expiry, and restores the platform timeout", () => {
  recorder.install();
  const first = AbortSignal.timeout(1500);
  const second = AbortSignal.timeout(5000);
  expect(recorder.deadlines).toEqual([1500, 5000]);
  expect([first.aborted, second.aborted]).toEqual([false, false]);
  recorder.expire();
  expect([first.aborted, second.aborted]).toEqual([true, true]);
  expect(first.reason).toBeInstanceOf(DOMException);
  recorder.restore();
  const restored = AbortSignal.timeout(60_000);
  expect(recorder.deadlines).toEqual([1500, 5000]);
  expect(restored).not.toBe(first);
  expect(restored.aborted).toBe(false);
});
