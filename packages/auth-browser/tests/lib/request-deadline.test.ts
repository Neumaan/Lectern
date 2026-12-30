// @vitest-environment jsdom
// The provider's browser client only sends requests where it finds a DOM.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { createClerkEmailChallenge, createClerkSignIn } from "../../index.ts";

const publishableKey = `pk_test_${btoa("clerk.lectern.test$")}`;
const fetchHarness = createFetchHarness();

// The provider's client keeps retrying its storage lock after a test ends. Restoring the real clock drops
// those timers, which would otherwise fire once the DOM is gone and fail the whole run.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchHarness.reset();
  fetchHarness.restore();
});

/** Records each provider request's signal and the deadline its signal was made for; the provider is down. */
function boundedProvider() {
  const deadlines: number[] = [];
  const sent: AbortSignal[] = [];
  const controller = new AbortController();
  fetchHarness.respondWith((_input, init) => {
    if (init?.signal) sent.push(init.signal);
    return new Response("down", { status: 503 });
  });
  fetchHarness.install();
  const timeout = (ms: number) => {
    deadlines.push(ms);
    return controller.signal;
  };
  return { deadlines, sent, controller, timeout };
}

test("an email challenge bounds every provider request by the configured deadline", async () => {
  const { deadlines, sent, controller, timeout } = boundedProvider();
  const challenge = createClerkEmailChallenge(publishableKey, { deadlineMs: 2500, timeout });
  expect(await challenge.start("tester@lectern.test")).toBe("unavailable");
  expect(sent.length).toBeGreaterThan(0);
  expect(deadlines).toEqual(sent.map(() => 2500));
  expect(sent.some((signal) => signal.aborted)).toBe(false);
  controller.abort();
  expect(sent.every((signal) => signal.aborted)).toBe(true);
});

test("sign-in bounds its provider requests by the configured deadline", async () => {
  const { deadlines, sent, timeout } = boundedProvider();
  const { email } = createClerkSignIn(publishableKey, "https://workspace.lectern.test/sign-in/google", {
    deadlineMs: 7000,
    timeout,
  });
  expect(await email.start("tester@lectern.test")).toBe("unavailable");
  expect(sent.length).toBeGreaterThan(0);
  expect(deadlines).toEqual(sent.map(() => 7000));
});

test("keeps the cancellation a page's own request hook set alongside the deadline", async () => {
  const { sent, timeout } = boundedProvider();
  const caller = new AbortController();
  // The provider client runs the page's window-level hook before the hooks registered on it.
  vi.stubGlobal("__internal_onBeforeRequest", (request: RequestInit) => {
    request.signal = caller.signal;
  });
  const challenge = createClerkEmailChallenge(publishableKey, { deadlineMs: 2500, timeout });
  expect(await challenge.start("tester@lectern.test")).toBe("unavailable");
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.some((signal) => signal === caller.signal || signal.aborted)).toBe(false);
  caller.abort();
  expect(sent.every((signal) => signal.aborted)).toBe(true);
});
