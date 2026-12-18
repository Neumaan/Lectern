import { expect, test } from "vitest";
import { createBrowserStack } from "./playwright.setup.ts";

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
  const setup = createBrowserStack(async () => {
    throw new Error("startup exploded");
  });
  await expect(setup()).rejects.toThrow("startup exploded");
});
