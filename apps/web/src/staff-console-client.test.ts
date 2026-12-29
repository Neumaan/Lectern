// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createTestFetch, jsonResponse } from "./tests/page-helpers.ts";
import type * as StaffClient from "./staff-console-client.ts";

const fetchHarness = createTestFetch();
let client: typeof StaffClient;

beforeAll(async () => {
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);
  fetchHarness.install();
  client = await import("./staff-console-client.ts");
}, 30_000);

afterEach(() => fetchHarness.reset());
afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

test("maps 429 rate-limit responses with integer Retry-After and requestId across history and readiness", async () => {
  fetchHarness.respondWith(() =>
    jsonResponse({ code: "RATE_LIMITED", message: "Too many.", requestId: "req-429-h" }, 429, {
      "retry-after": "30",
    }),
  );
  expect(await client.fetchConfigHistory()).toEqual({
    kind: "rate-limited",
    retryAfterSeconds: 30,
    requestId: "req-429-h",
  });

  fetchHarness.respondWith(() => new Response(null, { status: 429, headers: { "retry-after": "invalid" } }));
  expect(await client.checkReadiness()).toEqual({ kind: "rate-limited" });
});

test("validates /readyz responses with api-contract Zod schemas and reuses common error mapping", async () => {
  fetchHarness.respondWith(() => jsonResponse({ status: "ready" }, 200));
  expect(await client.checkReadiness()).toEqual({ kind: "ready" });

  fetchHarness.respondWith(() => jsonResponse({ status: "ok" }, 200));
  expect(await client.checkReadiness()).toEqual({ kind: "error" });

  fetchHarness.respondWith(() => jsonResponse({ status: "unavailable" }, 503));
  expect(await client.checkReadiness()).toEqual({ kind: "unavailable" });

  fetchHarness.respondWith(() => jsonResponse({ status: "degraded" }, 503));
  expect(await client.checkReadiness()).toEqual({ kind: "error" });

  fetchHarness.respondWith(() => new Response(null, { status: 401 }));
  expect(await client.checkReadiness()).toEqual({ kind: "signed-out" });

  fetchHarness.respondWith(() =>
    jsonResponse({ code: "REVERIFICATION_REQUIRED", message: "Verify.", requestId: "req-mfa" }, 403),
  );
  expect(await client.checkReadiness()).toEqual({ kind: "reverification-required", requestId: "req-mfa" });

  fetchHarness.respondWith(() => new Response(null, { status: 403 }));
  expect(await client.checkReadiness()).toEqual({ kind: "not-found" });
});
