import { createHmac } from "node:crypto";
import { defaultProductSettings } from "@acme/config";
import { listWebhookEvents } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { createLogger } from "@acme/logger";
import Fastify, { LogController } from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { loadApiStartup } from "./api-startup.ts";
import { registerClerkWebhookRoutes } from "./clerk-webhook-routes.ts";
import { createApi } from "./index.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const now = 1_765_000_000_000;
const subject = "user_webhook_test";
const secretBytes = Buffer.from("Synthetic Clerk webhook test key");

function delivery(id: string, payload: string, timestamp = now / 1_000) {
  const signature = createHmac("sha256", secretBytes).update(`${id}.${timestamp}.${payload}`).digest("base64");
  return {
    method: "POST" as const,
    url: "/webhooks/clerk",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": String(timestamp),
      "svix-signature": `v2,ignored v1,${signature}`,
    },
    payload,
  };
}

function event(type: string, timestamp: number, data: Record<string, unknown>) {
  return JSON.stringify({ type, timestamp, object: "event", data: { id: subject, ...data } }, null, 2);
}

async function setupClerkWebhookApi() {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const { options } = loadApiStartup({
    APP_PROFILE: "local",
    OPERATIONS_TENANT_ID: tenantId,
    CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${secretBytes.toString("base64")}`,
  });
  const configured = options.clerkWebhook;
  const api = createApi(undefined, {
    ...options,
    database,
    clerkWebhook: configured && { ...configured, now: () => now },
  });
  onTestFinished(() => api.close());
  const account = await database.provisionAccount({
    provider: "clerk",
    subject,
    settings: defaultProductSettings,
    now: new Date(now),
  });
  const status = () => database.withTenant(account.tenantId, (tx) => tx.execute("SELECT status FROM app.users"));
  const events = () => database.withTenant(tenantId, (tx) => listWebhookEvents(tx, tenantId, "clerk"));
  return { api, database, account, status, events };
}

test("requires an Operations tenant and validates a configured signing secret", () => {
  const env = { APP_PROFILE: "local", CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${secretBytes.toString("base64")}` };
  expect(() => loadApiStartup(env)).toThrow("OPERATIONS_TENANT_ID");
  expect(() =>
    loadApiStartup({ ...env, OPERATIONS_TENANT_ID: tenantId, CLERK_WEBHOOK_SIGNING_SECRET: "invalid" }),
  ).toThrow("CLERK_WEBHOOK_SIGNING_SECRET");
});

const banPayload = () =>
  event("user.updated", now - 4, {
    banned: true,
    updated_at: now - 40,
    email_addresses: ["test@example.com"],
  });

test("rejects invalid signatures, stale timestamps, invalid payloads and ignored events", async () => {
  const { api, status, events } = await setupClerkWebhookApi();
  const ban = banPayload();
  expect((await api.inject({ ...delivery("msg_ban", ban), payload: `${ban} ` })).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_ban", ban, now / 1_000 - 301))).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_ban", ban, now / 1_000 + 301))).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_invalid", event("user.updated", now, {})))).statusCode).toBe(400);
  expect(
    (await api.inject(delivery("msg_ignored", event("user.created", now, { banned: true })))).statusCode,
  ).toBe(204);
  expect(await events()).toEqual([]);
  expect(await status()).toEqual([{ status: "active" }]);
}, 30_000);

test("syncs Clerk bans, unbans, deletions and out-of-order deliveries in the Operations tenant", async () => {
  const { api, database, account, status, events } = await setupClerkWebhookApi();
  const ban = banPayload();
  expect((await api.inject(delivery("msg_ban", ban))).statusCode).toBe(204);
  expect(await status()).toEqual([{ status: "disabled" }]);
  const unban = event("user.updated", now - 2, { banned: false, updated_at: now - 20 });
  expect((await api.inject(delivery("msg_unban", unban))).statusCode).toBe(204);
  expect((await api.inject(delivery("msg_ban", ban))).statusCode).toBe(204);
  const late = event("user.updated", now - 1, { banned: true, updated_at: now - 30 });
  expect((await api.inject(delivery("msg_late", late))).statusCode).toBe(204);
  expect(await status()).toEqual([{ status: "active" }]);
  const del = event("user.deleted", now - 1, { deleted: true });
  expect((await api.inject(delivery("msg_delete", del))).statusCode).toBe(204);
  const lateUnban = event("user.updated", now, { banned: false });
  expect((await api.inject(delivery("msg_late_unban", lateUnban))).statusCode).toBe(204);
  expect(await status()).toEqual([{ status: "disabled" }]);
  const recorded = await events();
  expect(recorded.map(({ eventId }) => eventId).sort()).toEqual([
    "msg_ban",
    "msg_delete",
    "msg_late",
    "msg_late_unban",
    "msg_unban",
  ]);
  expect(recorded.find(({ eventId }) => eventId === "msg_ban")?.payload).toEqual({
    status: "disabled",
    timestamp: now - 4,
  });
  expect(
    await database.withTenant(account.tenantId, (tx) => listWebhookEvents(tx, account.tenantId, "clerk")),
  ).toEqual([]);
}, 30_000);

async function startFakeBanDodoServer(patchRequests: string[]) {
  const dodoServer = createLocalHttpServerHarness();
  const dodoUrl = await dodoServer.start((req, res) => {
    if (req.method === "PATCH" && req.url === "/subscriptions/sub_stale_ban") {
      patchRequests.push(req.url);
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ subscription_id: "sub_stale_ban", cancel_at_next_billing_date: true }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" }).end("{}");
  });
  onTestFinished(() => dodoServer.close());
  return dodoUrl;
}

async function createBanTestApi(dodoUrl: string) {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const api = Fastify({
    loggerInstance: createLogger({ write: () => undefined }),
    logController: new LogController({ disableRequestLogging: true }),
  });
  registerClerkWebhookRoutes(api, database, {
    tenantId,
    signingSecret: `whsec_${secretBytes.toString("base64")}`,
    toleranceSeconds: 300,
    now: () => now,
    accountBan: {
      dodo: {
        apiBaseUrl: dodoUrl,
        apiKey: "offline-test-key",
        checkoutOrigin: "https://checkout.dodopayments.com",
        deadlineMs: 2_000,
        maxAttempts: 1,
        baseBackoffMs: 10,
        maxBackoffMs: 20,
      },
      purchaseSync: { deadlineMs: 2_000 },
    },
  });
  onTestFinished(() => api.close());
  return { api, database };
}

async function seedActiveBanSubscription(
  database: Awaited<ReturnType<typeof createMigratedPgliteDatabase>>,
  accountTenantId: typeof tenantId,
) {
  await database.withTenant(accountTenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
    );
    const [order] = await tx.execute<{ id: string }>(
      `INSERT INTO app.billing_orders (
          tenant_id, request_key, kind, offer_key, interval_months, usd_cents, tax_included, credits,
          dodo_product_id, settings_version, status, created_at, expires_at, settled_at
        )
        VALUES (
          app.current_tenant_id(), '0199f0c0-0000-7000-8000-000000009001', 'plan', 'starter', 1, 1500,
          false, 300, 'pdt_starter', 1, 'paid', $1::timestamptz, $1::timestamptz + interval '1 hour', $1::timestamptz
        )
        RETURNING id`,
      [new Date(now)],
    );
    if (order === undefined) throw new Error("Expected inserted order");
    await tx.execute(
      `INSERT INTO app.subscriptions (
          tenant_id, order_id, dodo_subscription_id, dodo_status, cancel_at_period_end, created_at
        )
        VALUES (app.current_tenant_id(), $1, 'sub_stale_ban', 'active', false, $2)`,
      [order.id, new Date(now)],
    );
  });
}

test("stale disable event does not stop renewal in Dodo", async () => {
  const patchRequests: string[] = [];
  const dodoUrl = await startFakeBanDodoServer(patchRequests);
  const { api, database } = await createBanTestApi(dodoUrl);
  const account = await database.provisionAccount({
    provider: "clerk",
    subject,
    settings: defaultProductSettings,
    now: new Date(now),
  });
  await seedActiveBanSubscription(database, account.tenantId);

  const readCancelFlag = async () =>
    (
      await database.withTenant(account.tenantId, (tx) =>
        tx.execute(
          "SELECT cancel_at_period_end FROM app.subscriptions WHERE dodo_subscription_id = 'sub_stale_ban'",
        ),
      )
    )[0];

  const unban = event("user.updated", now - 2, { banned: false, updated_at: now - 20 });
  expect((await api.inject(delivery("msg_fresh_unban", unban))).statusCode).toBe(204);
  const staleBan = event("user.updated", now - 1, { banned: true, updated_at: now - 30 });
  expect((await api.inject(delivery("msg_stale_ban", staleBan))).statusCode).toBe(204);
  expect(patchRequests).toEqual([]);
  expect(await readCancelFlag()).toEqual({ cancel_at_period_end: false });

  const freshBan = event("user.updated", now, { banned: true, updated_at: now - 10 });
  expect((await api.inject(delivery("msg_fresh_ban", freshBan))).statusCode).toBe(204);
  expect(patchRequests).toEqual(["/subscriptions/sub_stale_ban"]);
  expect(await readCancelFlag()).toEqual({ cancel_at_period_end: true });
}, 30_000);
