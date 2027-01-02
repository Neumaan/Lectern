// @vitest-environment jsdom
import { defaultProductSettings } from "@acme/config";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createTestFetch, jsonResponse } from "./tests/page-helpers.ts";
import { commandOutcome, twoVersionHistory } from "./tests/staff-fixtures.ts";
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

const refusal = { code: "VALIDATION_ERROR", message: "Check the fields.", requestId: "req-billing" };
const publishRequest = { expectedVersion: 1, idempotencyKey: "publish-1", settings: defaultProductSettings };
const newerSettings = { ...defaultProductSettings, uiLabels: { close: "Shut", dockPanel: "Dock panel" } };

test("asks for marketing/billing details on settings calls and keeps catalog refusals", async () => {
  const accepts: (string | null)[] = [];
  const catalogRefusal = { reason: "price_mismatch", offer: "Starter" };
  fetchHarness.respondWith((input, init) => {
    accepts.push(new Request(input, init).headers.get("accept"));
    return jsonResponse({ ...refusal, catalogRefusal }, 400);
  });
  const expected = { kind: "error", requestId: "req-billing", catalogRefusal };
  expect(await client.publishConfig(publishRequest)).toEqual(expected);
  const rollback = { expectedVersion: 2, sourceVersion: 1, idempotencyKey: "rollback-1", reason: "Undo" };
  expect(await client.rollbackConfig(rollback)).toEqual(expected);
  await client.reviewConfig({ settings: defaultProductSettings });
  await client.checkReadiness();
  expect(accepts).toEqual([
    ...Array.from({ length: 3 }, () => "application/json; profile=marketing"),
    "application/json",
  ]);
});

test("keeps other billing errors generic", async () => {
  const issues = [{ path: "billing", message: "Check this field and enter a valid value." }];
  fetchHarness.respondWith(() => jsonResponse({ ...refusal, issues }, 400));
  expect(await client.publishConfig(publishRequest)).toEqual({ kind: "error", requestId: "req-billing" });
});

test("loads history from a newer API and keeps the settings this build does not know", async () => {
  const history = twoVersionHistory(2);
  const versions = history.versions.map((entry) => ({ ...entry, settings: newerSettings }));
  const accepts: (string | null)[] = [];
  fetchHarness.respondWith((input, init) => {
    accepts.push(
      new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get("accept"),
    );
    return jsonResponse({ ...history, versions });
  });
  const result = await client.fetchConfigHistory();
  expect(accepts).toEqual(["application/json; profile=marketing"]);
  expect(result).toEqual({ kind: "ok", data: { ...history, versions } });
});

test("reads review, publish and repair replies that carry fields this build does not know", async () => {
  const review = { activeVersion: 2, currentSettings: null, changedFields: ["uiLabels"] };
  fetchHarness.respondWith(() => jsonResponse({ ...review, candidate: newerSettings }));
  expect(await client.reviewConfig({ settings: defaultProductSettings })).toEqual({
    kind: "ok",
    data: { ...review, candidate: { ...defaultProductSettings, uiLabels: { close: "Shut" } } },
  });
  const outcome = commandOutcome({ resultingVersion: 3 });
  fetchHarness.respondWith(() => jsonResponse({ ...outcome, region: "eu" }));
  const publish = { expectedVersion: 2, idempotencyKey: "k", settings: defaultProductSettings };
  expect(await client.publishConfig(publish)).toEqual({ kind: "ok", data: outcome });
  const repair = { status: "delivered", targetVersion: 3, skippedAsStale: false };
  fetchHarness.respondWith(() => jsonResponse({ ...repair, region: "eu" }));
  expect(await client.repairConfigDelivery()).toEqual({ kind: "ok", data: repair });
});
