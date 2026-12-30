import { createDatabase, listWebhookEvents, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { Writable } from "node:stream";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { signDodoWebhook } from "../../../tests/fakes/dodo-records.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";

const secret = `whsec_${Buffer.from("synthetic-dodo-webhook-key").toString("base64")}`;
const now = new Date("2027-01-10T09:00:00.000Z");
const nowSeconds = Math.floor(now.getTime() / 1_000);
const opsTenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000009");

async function setup() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { tenantId } = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_dodo_wh",
    settings: {},
    now,
  });
  const lines: string[] = [];
  const logger = createLogger(
    new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(chunk.toString("utf8"));
        cb();
      },
    }),
  );
  const api = createApi(logger, {
    database,
    billing: dodo.billing,
    dodoWebhook: { tenantId: opsTenant, signingSecret: secret, toleranceSeconds: 300, now: () => now.getTime() },
  });
  onTestFinished(() => api.close());
  await api.ready();
  return { api, database, dodo, tenantId, lines };
}

async function insertOrder(
  database: ReturnType<typeof createDatabase>,
  tenantId: ReturnType<typeof tenantIdSchema.parse>,
) {
  const [orderRow] = await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
    );
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), gen_random_uuid(), 'plan', 'starter', 1, 1500, false, 300, 'starter-1',
          1, $1::timestamptz, $1::timestamptz + interval '1 hour')
        RETURNING id`,
      [now],
    );
  });
  return String(orderRow?.["id"]);
}

async function seedPaidPlan({ database, dodo, tenantId }: Awaited<ReturnType<typeof setup>>) {
  const metadata = { order_id: await insertOrder(database, tenantId), tenant_id: tenantId };
  const customer = { customer_id: "cus_wh", email: "secret-buyer@example.com", name: "Private Name" };
  dodo.records.subscriptions.set("sub_wh", {
    subscription_id: "sub_wh",
    product_id: "starter-1",
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: "2027-01-10T09:00:00.000Z",
    next_billing_date: "2027-02-10T09:00:00.000Z",
    created_at: "2027-01-10T09:00:00.000Z",
    metadata,
  });
  dodo.records.payments.set("pay_wh", {
    payment_id: "pay_wh",
    subscription_id: "sub_wh",
    customer,
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: "2027-01-10T09:00:00.000Z",
    metadata,
    refunds: [],
    disputes: [],
  });
  return JSON.stringify({
    business_id: "bus_1",
    type: "payment.succeeded",
    timestamp: now.toISOString(),
    data: { payment_id: "pay_wh", customer },
  });
}

test("POST /webhooks/dodo verifies signature and timestamp, rejects bad ones, and stores no PII", async () => {
  const ctx = await setup();
  const payload = await seedPaidPlan(ctx);
  const post = (id: string, timestampSeconds: number) =>
    ctx.api.inject({
      method: "POST",
      url: "/webhooks/dodo",
      headers: {
        "content-type": "application/json",
        ...signDodoWebhook(payload, { secret, id, timestampSeconds }),
      },
      payload,
    });

  expect((await post("evt_stale", nowSeconds - 600)).statusCode).toBe(403);
  expect((await post("evt_1", nowSeconds)).statusCode).toBe(204);

  const stored = await ctx.database.withTenant(ctx.tenantId, (tx) => listWebhookEvents(tx, ctx.tenantId, "dodo"));
  expect(stored).toHaveLength(1);
  expect(JSON.stringify(stored[0]?.payload)).not.toContain("secret-buyer@example.com");
  expect(JSON.stringify(stored[0]?.payload)).not.toContain("Private Name");
  expect(ctx.lines.join("")).not.toContain("v1,");
}, 30_000);

test("logger redacts the webhook-signature header", () => {
  const lines: string[] = [];
  const logger = createLogger(
    new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(chunk.toString("utf8"));
        cb();
      },
    }),
  );
  logger.info({ headers: { "webhook-signature": "v1,super-secret-sig" } }, "incoming");
  expect(lines.join("")).not.toContain("super-secret-sig");
});

test("failed sync stores nothing so Dodo's retry succeeds, and unknown event records a mismatch", async () => {
  const { api, database, dodo } = await setup();
  const payload = JSON.stringify({
    business_id: "bus_1",
    type: "payment.succeeded",
    timestamp: now.toISOString(),
    data: { payment_id: "pay_flaky" },
  });
  const headers = {
    "content-type": "application/json",
    ...signDodoWebhook(payload, { secret, id: "evt_retry", timestampSeconds: nowSeconds }),
  };

  dodo.records.failures.set("/payments/pay_flaky", 503);
  const failed = await api.inject({ method: "POST", url: "/webhooks/dodo", headers, payload });
  expect(failed.statusCode).toBe(503);
  expect(await database.withTenant(opsTenant, (tx) => listWebhookEvents(tx, opsTenant, "dodo"))).toEqual([]);

  dodo.records.failures.clear();
  const retried = await api.inject({ method: "POST", url: "/webhooks/dodo", headers, payload });
  expect(retried.statusCode).toBe(204);
  const mismatches = await database.withTenant(opsTenant, (tx) =>
    tx.execute("SELECT kind, dodo_reference FROM app.billing_mismatches"),
  );
  expect(mismatches).toEqual([{ kind: "unknown_purchase", dodo_reference: "pay_flaky" }]);
}, 30_000);
