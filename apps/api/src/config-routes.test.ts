import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConfigActor } from "@acme/authz";
import { defaultLimits, limitsFor } from "@acme/config";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { createFilePublicSettingsStore, initializePublicCopy } from "./public-settings-store.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const userId = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const delivery = limitsFor("settingsDelivery", defaultLimits);
const cleanup: Array<() => Promise<unknown>> = [];
const actors = new Map<string, ConfigActor>([
  ["reviewer", { kind: "staff", tenantId, userId, permissions: ["config:history"] }],
  [
    "publisher",
    { kind: "staff", tenantId, userId, permissions: ["config:history", "config:publish", "config:rollback"] },
  ],
]);
const base = { appName: "LiveBrand", artifactTypes: [{ key: "slides", label: "Presentations", available: true }] };

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((fn) => fn()));
});

async function createTestHarness() {
  const folder = await mkdtemp(join(tmpdir(), "slides-routes-"));
  const filePath = join(folder, "public-copy.json");
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  await initializePublicCopy(
    filePath,
    { appName: "Lectern", artifactTypes: base.artifactTypes },
    "2026-12-23T10:00:00.000Z",
  );
  const api = createApi(undefined, {
    database: await createMigratedPgliteDatabase(),
    publicSettingsStore: createFilePublicSettingsStore(delivery, filePath),
    operatorHarness: {
      enabled: true,
      resolveActor: (request) =>
        typeof request.headers["x-test-actor"] === "string"
          ? actors.get(request.headers["x-test-actor"])
          : undefined,
    },
  });
  cleanup.push(() => api.close());
  return api;
}

const postPublish = (
  api: { inject: ReturnType<typeof createApi>["inject"] },
  actor: string,
  payload: Record<string, unknown>,
  requestId?: string,
) =>
  api.inject({
    method: "POST",
    url: "/internal/config/publish",
    headers: { "x-test-actor": actor, ...(requestId ? { "x-request-id": requestId } : {}) },
    payload,
  });

test("rejects unauthorized and invalid publish requests with correlated error IDs", async () => {
  const api = await createTestHarness();
  const denied = await postPublish(
    api,
    "reviewer",
    { expectedVersion: 0, idempotencyKey: "k-d", settings: base },
    "req-deny",
  );
  expect([denied.statusCode, denied.json()]).toEqual([
    403,
    expect.objectContaining({ code: "FORBIDDEN", requestId: "req-deny" }),
  ]);
  const invalid = await postPublish(
    api,
    "publisher",
    { expectedVersion: 0, idempotencyKey: "k-b", settings: { appName: "<bad>" } },
    "req-bad",
  );
  expect([invalid.statusCode, invalid.json()]).toEqual([
    400,
    expect.objectContaining({ code: "VALIDATION_ERROR", requestId: "req-bad" }),
  ]);
}, 30_000);

test("publishes over HTTP, rejects stale writes, and serves history to reviewers", async () => {
  const api = await createTestHarness();
  const published = await postPublish(api, "publisher", {
    expectedVersion: 0,
    idempotencyKey: "k-1",
    settings: { ...base, copy: { homeLead: "Dynamic lead copy." } },
  });
  expect([published.statusCode, published.json()]).toEqual([
    200,
    expect.objectContaining({ status: "delivered", resultingVersion: 1 }),
  ]);
  expect((await api.inject("/public/branding")).json()).toEqual({
    appName: "LiveBrand",
    faviconUrl: "/favicon.png",
  });
  expect((await api.inject("/public/content")).json()).toMatchObject({ copy: { homeLead: "Dynamic lead copy." } });

  const stale = await postPublish(api, "publisher", {
    expectedVersion: 0,
    idempotencyKey: "k-stale",
    settings: base,
  });
  expect(stale.statusCode).toBe(409);
  const history = await api.inject({
    method: "GET",
    url: "/internal/config/history",
    headers: { "x-test-actor": "reviewer" },
  });
  expect(history.json()).toMatchObject({ activeVersion: 1 });
}, 30_000);

test("enforces published feature flags and localization across public and RPC routes", async () => {
  const api = await createTestHarness();
  const gated = await postPublish(api, "publisher", {
    expectedVersion: 0,
    idempotencyKey: "k-gated",
    settings: {
      ...base,
      theme: { defaultMode: "dark", light: { background: "#EEF2FF" } },
      features: { artifactCatalog: false, themeSync: false, helpPage: false },
      localization: { locale: "ar", direction: "rtl" },
    },
  });
  expect(gated.statusCode).toBe(200);
  expect((await api.inject("/rpc/workspace/bootstrap")).json()).toEqual({
    json: { appName: "LiveBrand", artifactTypes: [] },
  });
  expect((await api.inject("/rpc/workspace/theme")).json()).toEqual({ json: {} });
  expect((await api.inject("/public/features")).json()).toMatchObject({
    artifactCatalog: false,
    themeSync: false,
    helpPage: false,
  });
  expect((await api.inject("/public/localization")).json()).toMatchObject({
    locale: "ar",
    direction: "rtl",
  });
}, 30_000);
