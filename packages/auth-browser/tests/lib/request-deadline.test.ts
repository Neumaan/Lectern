import { expect, test } from "vitest";
import { boundRequestBy } from "../../lib/request-deadline.ts";

function recordingTimeout() {
  const deadlines: number[] = [];
  const controller = new AbortController();
  const timeout = (ms: number) => {
    deadlines.push(ms);
    return controller.signal;
  };
  return { deadlines, controller, timeout };
}

test("bounds a provider request by the configured deadline", () => {
  const { deadlines, controller, timeout } = recordingTimeout();
  const request: RequestInit = {};
  boundRequestBy(1500, timeout)(request);
  expect(deadlines).toEqual([1500]);
  expect(request.signal?.aborted).toBe(false);
  controller.abort();
  expect(request.signal?.aborted).toBe(true);
});

test("keeps the caller's own cancellation alongside the deadline", () => {
  const { deadlines, timeout } = recordingTimeout();
  const caller = new AbortController();
  const request: RequestInit = { signal: caller.signal };
  boundRequestBy(2500, timeout)(request);
  expect(deadlines).toEqual([2500]);
  caller.abort();
  expect(request.signal?.aborted).toBe(true);
});
