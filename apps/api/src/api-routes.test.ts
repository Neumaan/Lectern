import { CONFIG_HISTORY_PATH, defaultProductSettings } from "@acme/config";
import { listWebhookEvents } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { registerDatabaseRoutes, registerOptionalRoutes } from "./api-routes.ts";
import { billingInvoicePdfPath } from "./billing-invoice-routes.ts";
import { createEventStateSource } from "./event-stream.ts";
import { EVENT_STATE_PATH } from "./event-stream-routes.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { createMigratedAppDatabase } from "./tests/helpers.ts";
import { WEBHOOK_SIGNATURE_HEADER, WEBHOOK_TEST_PATH, signWebhookPayload } from "./webhook-routes.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000c1");
const webhookSecret = "whsec_api_routes_local_secret";

function createTestFastify() {
  const api = Fastify();
  api.decorateRequest("principal", null);
  onTestFinished(() => api.close());
  return api;
}

test("registerOptionalRoutes mounts event stream and skips db routes without a database", async () => {
  const api = createTestFastify();
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  const source = createEventStateSource<unknown>({ step: "idle" }, { maxHistory: 8 });
  registerOptionalRoutes(api, {
    store,
    options: { eventStreamSource: source },
    authorizeStaff: () => Promise.resolve(undefined),
    rateLimits: undefined,
    billingNotices: undefined,
  });

  const stateReply = await api.inject({ method: "GET", url: EVENT_STATE_PATH });
  const configReply = await api.inject({ method: "GET", url: CONFIG_HISTORY_PATH });
  const webhookReply = await api.inject({ method: "POST", url: WEBHOOK_TEST_PATH, payload: {} });
  expect([stateReply.statusCode, stateReply.headers["cache-control"], stateReply.json()]).toEqual([
    200,
    "no-store",
    { cursor: 0, state: { step: "idle" } },
  ]);
  expect([configReply.statusCode, webhookReply.statusCode]).toEqual([404, 404]);
});

async function setupOptionalDbRoutes() {
  const api = createTestFastify();
  const { database } = await createMigratedAppDatabase();
  onTestFinished(() => database.close());
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  const webhookHarness = {
    enabled: true as const,
    provider: "route-test",
    tenantId: operationsTenantId,
    signingSecret: webhookSecret,
  };
  registerOptionalRoutes(api, {
    store,
    options: { database, productSettings: defaultProductSettings, webhookHarness },
    authorizeStaff: () => Promise.resolve(undefined),
    rateLimits: undefined,
    billingNotices: undefined,
  });
  return { api, database };
}

test("registerOptionalRoutes mounts config and enabled webhook routes when database is present", async () => {
  const { api, database } = await setupOptionalDbRoutes();
  const payload = JSON.stringify({ eventId: "evt_route_1", eventType: "ping", data: { ok: true } });
  const hookReply = await api.inject({
    method: "POST",
    url: WEBHOOK_TEST_PATH,
    headers: {
      "content-type": "application/json",
      [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(payload, webhookSecret),
    },
    payload,
  });
  const configReply = await api.inject({ method: "GET", url: CONFIG_HISTORY_PATH });
  const stored = await database.withTenant(operationsTenantId, (tx) =>
    listWebhookEvents(tx, operationsTenantId, "route-test"),
  );
  expect(hookReply.statusCode).toBe(200);
  expect(hookReply.json()).toMatchObject({ replayed: false, eventId: "evt_route_1", eventType: "ping" });
  expect(configReply.statusCode).toBe(404);
  expect(stored.map((row) => row.eventId)).toEqual(["evt_route_1"]);
}, 30_000);

test("registerDatabaseRoutes is a no-op without database", async () => {
  const api = createTestFastify();
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  registerDatabaseRoutes(api, {}, { store, auth: undefined, billingNotices: undefined, rateLimits: undefined });

  const invoiceReply = await api.inject({ method: "GET", url: billingInvoicePdfPath("pay_missing") });
  const rpcReply = await api.inject({ method: "POST", url: "/private/rpc/billing/overview", payload: {} });
  expect([invoiceReply.statusCode, rpcReply.statusCode]).toEqual([404, 404]);
});

test("registerDatabaseRoutes registers invoice and private RPC routes and closes database on close", async () => {
  const api = Fastify();
  api.decorateRequest("principal", null);
  const { database } = await createMigratedAppDatabase();
  let closeCalls = 0;
  const trackedDatabase = {
    ...database,
    close: async () => {
      closeCalls += 1;
      await database.close();
    },
  };
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  registerDatabaseRoutes(
    api,
    { database: trackedDatabase },
    { store, auth: undefined, billingNotices: undefined, rateLimits: undefined },
  );

  const invoiceReply = await api.inject({ method: "GET", url: billingInvoicePdfPath("pay_1") });
  const rpcReply = await api.inject({ method: "POST", url: "/private/rpc/billing/overview", payload: {} });
  expect([invoiceReply.statusCode, rpcReply.statusCode]).toEqual([401, 401]);
  await api.close();
  expect(closeCalls).toBe(1);
}, 30_000);
