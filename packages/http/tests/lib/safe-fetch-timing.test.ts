import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { safeFetch, type HttpBudget } from "../../index.ts";

const server = createLocalHttpServerHarness();
afterEach(() => server.close());
const budget: HttpBudget = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 100, maxBackoffMs: 2_000 };

function startSlowRetry() {
  return server.start((_req, res) => {
    res.writeHead(503, { "retry-after": "1" });
    res.end("retry later");
  });
}

test("waits with the default sleep timer between retryable failures", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(calls === 1 ? 503 : 200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
  const setSpy = vi.spyOn(globalThis, "setTimeout");
  const result = await safeFetch(`${base}/retry`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    random: () => 0,
  });
  const scheduledDelays = setSpy.mock.calls.map((call) => call[1]);
  setSpy.mockRestore();
  expect(result.isOk()).toBe(true);
  expect(calls).toBe(2);
  expect(scheduledDelays).toContain(50);
});

test.each([
  ["Error reason", new Error("cancelled by caller")],
  ["non-Error reason", "caller stopped"],
])("aborts default sleep with %s and clears timers", async (_label, reason) => {
  const base = await startSlowRetry();
  const controller = new AbortController();
  const clearSpy = vi.spyOn(globalThis, "clearTimeout");
  let resolveSleepStarted: (() => void) | undefined;
  const sleepStarted = new Promise<void>((resolve) => {
    resolveSleepStarted = resolve;
  });
  const pending = safeFetch(`${base}/slow-retry`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: controller.signal,
    random: () => {
      queueMicrotask(() => resolveSleepStarted?.());
      return 0;
    },
  });
  await sleepStarted;
  const before = clearSpy.mock.calls.length;
  controller.abort(reason);
  const result = await pending;
  const cleared = clearSpy.mock.calls.length - before;
  clearSpy.mockRestore();
  expect(result.isErr() ? result.error.code : undefined).toBe("CANCELLED");
  expect(cleared).toBeGreaterThanOrEqual(1);
});

test("returns CANCELLED when caller aborts an in-flight request or before deadline check", async () => {
  const preAborted = new AbortController();
  preAborted.abort();
  let clockCalls = 0;
  const early = await safeFetch("http://127.0.0.1:1/never", {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: preAborted.signal,
    now: () => {
      clockCalls += 1;
      return 0;
    },
  });
  expect(early.isErr() ? early.error.code : undefined).toBe("CANCELLED");
  expect(clockCalls).toBe(1);

  const base = await server.start((_req, res) => {
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    }, 300);
  });
  const controller = new AbortController();
  const pending = safeFetch(`${base}/slow`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 25);
  const inFlight = await pending;
  expect(inFlight.isErr() ? inFlight.error.code : undefined).toBe("CANCELLED");
});

test("returns TIMEOUT at zero remaining deadline and does not retry deadline aborts", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    setTimeout(() => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    }, 250);
  });
  let clockCalls = 0;
  const setSpy = vi.spyOn(globalThis, "setTimeout");
  const zero = await safeFetch(`${base}/item`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 500,
    now: () => ((clockCalls += 1) === 1 ? 1_000 : 1_500),
  });
  const timerCalls = setSpy.mock.calls.length;
  setSpy.mockRestore();
  expect(zero.isErr() && zero.error._tag === "TimeoutFailure" ? zero.error.deadlineMs : -1).toBe(500);
  expect(zero.isErr() ? zero.error.code : undefined).toBe("TIMEOUT");
  expect(calls).toBe(0);
  expect(timerCalls).toBe(0);

  const stalled = await safeFetch(`${base}/stall`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 60,
    now: () => 0,
    random: () => 0,
  });
  expect(stalled.isErr() ? stalled.error.code : undefined).toBe("TIMEOUT");
  expect(calls).toBe(1);
});

test("passes caller signal to sleep and maps sleep rejection or backoff abort to CANCELLED", async () => {
  const base = await startSlowRetry();
  const controller = new AbortController();
  let observedSignal: AbortSignal | undefined;
  const rejected = await safeFetch(`${base}/down`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: controller.signal,
    now: () => 0,
    random: () => 0,
    sleep: (_ms, signal) => {
      observedSignal = signal;
      return Promise.reject(new Error("sleep interrupted"));
    },
  });
  expect(rejected.isErr() ? rejected.error.code : undefined).toBe("CANCELLED");
  expect(observedSignal).toBe(controller.signal);

  const duringBackoff = new AbortController();
  const aborted = await safeFetch(`${base}/down`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    signal: duringBackoff.signal,
    now: () => 0,
    random: () => {
      duringBackoff.abort(new Error("abort during backoff"));
      return 0;
    },
  });
  expect(aborted.isErr() ? aborted.error.code : undefined).toBe("CANCELLED");
});

test("maps connection failures as retryable and retries after backoff", async () => {
  let clock = 0;
  const delays: number[] = [];
  const result = await safeFetch("http://127.0.0.1:1/unreachable", {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    maxAttempts: 2,
    now: () => clock,
    random: () => 0,
    sleep: (ms) => {
      delays.push(ms);
      clock += ms;
      return Promise.resolve();
    },
  });
  expect(result.isErr() ? result.error.code : undefined).toBe("CONNECTION_FAILED");
  expect(delays).toEqual([50]);
});

test("returns TIMEOUT when deadline expires during retry sleep without caller abort", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(503);
    res.end("retry later");
  });
  const result = await safeFetch(`${base}/sleep-timeout`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 100,
    now: () => 0,
    random: () => 0,
    sleep: (_ms, signal) =>
      new Promise<void>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Deadline exceeded", "TimeoutError")), {
          once: true,
        });
      }),
  });
  expect(result.isErr() ? result.error.code : undefined).toBe("TIMEOUT");
  expect(result.isErr() && result.error._tag === "TimeoutFailure" ? result.error.deadlineMs : -1).toBe(100);
});
