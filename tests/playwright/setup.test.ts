import { expect, onTestFinished, test, vi } from "vitest";
import setup, { createBrowserStack } from "./setup.ts";

test("waits for the ready signal, then cancels the real stack on teardown", async () => {
  const events: string[] = [];
  let markReady: (() => void) | undefined;
  let signalSeen: AbortSignal | undefined;
  const start = (mode: "dev" | "start", ready: () => void, signal?: AbortSignal) => {
    events.push(`start:${mode}`);
    markReady = ready;
    signalSeen = signal;
    return new Promise<void>((resolve) => {
      signal?.addEventListener("abort", () => {
        events.push("cancel");
        resolve();
      });
    });
  };
  const setup = createBrowserStack(start);
  const pending = setup();
  expect(events).toEqual(["start:start"]);
  expect(markReady).toBeTypeOf("function");
  markReady?.();
  const teardown = await pending;
  expect(events).toEqual(["start:start"]);
  expect(signalSeen?.aborted).toBe(false);
  await teardown();
  expect(events).toEqual(["start:start", "cancel"]);
  expect(signalSeen?.aborted).toBe(true);
});

test("rejects when the stack stops before it becomes ready", async () => {
  const setup = createBrowserStack(async () => {});
  await expect(setup()).rejects.toThrow("The Slides stack stopped before it was ready.");
});

test("propagates a startup failure from the stack", async () => {
  const setup = createBrowserStack(() => Promise.reject(new Error("startup exploded")));
  await expect(setup()).rejects.toThrow("startup exploded");
});

test("observes a mid-suite crash without unhandledRejection and rethrows on teardown", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => {
    unhandled.push(reason);
  };
  process.on("unhandledRejection", onUnhandled);
  try {
    const crash = new Error("mid-suite crash");
    let failStack: ((reason?: unknown) => void) | undefined;
    let signalSeen: AbortSignal | undefined;
    const setup = createBrowserStack((_mode, ready, signal) => {
      signalSeen = signal;
      ready();
      return new Promise<void>((_resolve, reject) => {
        failStack = reject;
      });
    });
    const teardown = await setup();
    failStack?.(crash);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(unhandled).toEqual([]);
    await expect(teardown()).rejects.toBe(crash);
    expect(signalSeen?.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(unhandled).toEqual([]);
  } finally {
    process.removeListener("unhandledRejection", onUnhandled);
  }
});

test.each(["staging", "production"])(
  "refuses to start the offline Clerk fixture in the hosted %s environment",
  async (environment) => {
    vi.stubEnv("APP_ENVIRONMENT", environment);
    onTestFinished(() => void vi.unstubAllEnvs());
    await expect(setup()).rejects.toThrow("The offline Clerk fixture cannot run in a hosted environment.");
    expect("SLIDES_E2E_OPERATOR_TOKEN" in process.env).toBe(false);
    expect("SLIDES_E2E_STAFF_TOKEN" in process.env).toBe(false);
  },
);
