import { safeFetch, type HttpBudget } from "../../index.ts";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { z } from "zod";
import { afterEach, expect, test, vi } from "vitest";

const budget: HttpBudget = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 100, maxBackoffMs: 2_000 };

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

async function captureAbortEvents<T>(run: () => Promise<T>) {
  const addSpy = vi.spyOn(AbortSignal.prototype, "addEventListener");
  const removeSpy = vi.spyOn(AbortSignal.prototype, "removeEventListener");
  try {
    const result = await run();
    return {
      result,
      adds: addSpy.mock.calls.map((call) => ({ type: call[0], options: call[2] })),
      removals: removeSpy.mock.calls.map((call) => call[0]),
    };
  } finally {
    addSpy.mockRestore();
    removeSpy.mockRestore();
  }
}

test("subtracts current time when checking the retry delay budget", async () => {
  let calls = 0;
  let nowCalls = 0;
  let slept = false;
  const base = await server.start((_req, res) => {
    calls += 1;
    res.writeHead(429, { "retry-after": "2" });
    res.end("busy");
  });
  const result = await safeFetch(`${base}/data`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
    deadlineMs: 2_000,
    now: () => ((nowCalls += 1) <= 3 ? 1_000 : 1_500),
    random: () => 0,
    sleep: () => {
      slept = true;
      return Promise.resolve();
    },
  });
  expect(result.isErr() ? result.error.code : undefined).toBe("RATE_LIMITED");
  expect(calls).toBe(1);
  expect(slept).toBe(false);
});

test("clears request deadline timers after a successful response", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  const clearSpy = vi.spyOn(globalThis, "clearTimeout");
  const result = await safeFetch(`${base}/item`, {
    ...budget,
    schema: z.object({ ok: z.boolean() }),
  });
  const clearCalls = clearSpy.mock.calls.length;
  clearSpy.mockRestore();
  expect(result.isOk()).toBe(true);
  expect(clearCalls).toBeGreaterThanOrEqual(2);
});

test("registers abort listeners once and removes them after a stalled body timeout", async () => {
  const base = await server.start((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.write('{"ok":');
  });
  const { result, adds, removals } = await captureAbortEvents(() =>
    safeFetch(`${base}/stall`, {
      ...budget,
      schema: z.object({ ok: z.boolean() }),
      deadlineMs: 60,
      maxAttempts: 1,
    }),
  );
  expect(result.isErr() ? result.error.code : undefined).toBe("TIMEOUT");
  expect(adds.length).toBeGreaterThan(0);
  expect(
    adds.every((call) => call.type === "abort" && typeof call.options === "object" && call.options?.once === true),
  ).toBe(true);
  expect(removals.every((type) => type === "abort")).toBe(true);
  expect(removals.length).toBeGreaterThanOrEqual(3);
});

test("removes abort listeners after the default sleep timer completes", async () => {
  let calls = 0;
  const base = await server.start((_req, res) => {
    calls += 1;
    const status = calls > 1 ? 200 : 503;
    res.writeHead(status, { "content-type": "application/json" });
    res.end('{"ok":true}');
  });
  const { result, adds, removals } = await captureAbortEvents(() =>
    safeFetch(`${base}/retry`, {
      ...budget,
      schema: z.object({ ok: z.boolean() }),
      random: () => 0,
    }),
  );
  expect(result.isOk()).toBe(true);
  expect(calls).toBe(2);
  expect(adds.length).toBeGreaterThan(0);
  expect(removals.length).toBeGreaterThan(0);
});
