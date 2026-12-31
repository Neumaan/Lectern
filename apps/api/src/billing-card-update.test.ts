import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { createOperations } from "@acme/billing";
import { defaultProductSettings } from "@acme/config";
import type { Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const url = "/private/rpc/billing/card/update";
const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const requestKey = "0199f0c0-0000-7000-8000-000000000801";

async function insertTestOrder(database: Database, tenantId: TenantId, start: Date): Promise<string> {
  const [orderRow] = await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
    );
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1', 1,
          $2::timestamptz, $2::timestamptz + interval '1 hour') RETURNING id`,
      ["0199f0c0-0000-7000-8000-000000000800", start],
    );
  });
  return String(orderRow?.["id"]);
}

async function seedLiveSub(database: Database, dodo: Awaited<ReturnType<typeof startDodo>>, tenantId: TenantId) {
  const start = new Date("2027-01-10T09:00:00.000Z");
  const end = new Date("2027-02-10T09:00:00.000Z");
  const metadata = { order_id: await insertTestOrder(database, tenantId, start), tenant_id: tenantId };
  const customer = { customer_id: "cus_api_card", email: "buyer@example.com", name: "Buyer" };
  dodo.records.subscriptions.set("sub_api_card", {
    subscription_id: "sub_api_card",
    product_id: "starter-1",
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: start.toISOString(),
    next_billing_date: end.toISOString(),
    created_at: start.toISOString(),
    metadata,
  });
  dodo.records.payments.set("pay_api_card", {
    payment_id: "pay_api_card",
    subscription_id: "sub_api_card",
    product_cart: [{ product_id: "starter-1", quantity: 1 }],
    customer,
    total_amount: 1_500,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: start.toISOString(),
    metadata,
    refunds: [],
    disputes: [],
  });
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => start,
  });
  await ops.syncPurchase({ kind: "payment", id: "pay_api_card" });
}

test("card update route is authenticated, write-limited, strict about inputs, and isolated per tenant", async () => {
  const first = clerkFixture(origin, "active", "cardowner", "user_card_owner");
  const second = clerkFixture(origin, "active", "cardother", "user_card_other");
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { api, database, firstAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    operationsTenantId,
    billing: dodo.billing,
  });
  expect(isPrivateRpcWritePath(url)).toBe(true);
  const anonymous = await injectPrivateRpc(api, { url, input: { requestKey } });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  expect(
    (await injectPrivateRpc(api, { url, token: first.workspaceToken, input: { requestKey, cardNumber: "4242" } }))
      .statusCode,
  ).toBe(400);
  await seedLiveSub(database, dodo, firstAccount.tenantId);
  const otherReply = await injectPrivateRpc(api, {
    url,
    token: second.workspaceToken,
    input: { requestKey: "0199f0c0-0000-7000-8000-000000000802" },
  });
  expect([otherReply.statusCode, otherReply.json()]).toEqual([
    200,
    { json: { status: "refused", reason: "no_subscription" } },
  ]);
  const ownerReply = await injectPrivateRpc(api, { url, token: first.workspaceToken, input: { requestKey } });
  expect([ownerReply.statusCode, ownerReply.headers["cache-control"]]).toEqual([200, "no-store"]);
  const body = z
    .object({ json: z.object({ status: z.literal("open"), url: z.string() }) })
    .parse(ownerReply.json()).json;
  expect(body.url.startsWith(`${dodo.options.checkoutOrigin}/update-payment-method/`)).toBe(true);
  expect(dodo.records.paymentMethodUpdates[0]?.returnUrl).toBe(`${origin}/app/billing`);
}, 30_000);
