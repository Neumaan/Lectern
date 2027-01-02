import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import type { TenantTransaction } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const cancelUrl = "/private/rpc/billing/subscription/cancel";
const undoUrl = "/private/rpc/billing/subscription/undo";
const origin = "https://app.example.test";
const opsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const key = (n: number) => `0199f0c0-0000-4000-9000-${String(n).padStart(12, "0")}`;
const start = new Date("2027-01-10T09:00:00.000Z");
const end = new Date("2099-02-10T09:00:00.000Z");

async function insertSubRows(tx: TenantTransaction, suffix: string) {
  await tx.execute(
    "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
  );
  const [orderRow] = await tx.execute(
    `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
        tax_included, credits, dodo_product_id, settings_version, status, created_at, expires_at, settled_at)
      VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1', 1, 'paid',
        $2::timestamptz, $2::timestamptz + interval '1 hour', $2::timestamptz) RETURNING id`,
    [key(suffix.length + 50), start],
  );
  const orderId = String(orderRow?.["id"]);
  const [subId, payId] = [`sub_${suffix}`, `pay_${suffix}`];
  await tx.execute(
    `INSERT INTO app.payments (tenant_id, dodo_payment_id, order_id, dodo_subscription_id, total_cents,
        tax_cents, currency, status, charged_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, 1500, 0, 'USD', 'succeeded', $4)`,
    [payId, orderId, subId, start],
  );
  const [subRow] = await tx.execute(
    `INSERT INTO app.subscriptions (tenant_id, order_id, dodo_subscription_id, dodo_status, cancel_at_period_end, created_at)
      VALUES (app.current_tenant_id(), $1, $2, 'active', false, $3) RETURNING id`,
    [orderId, subId, start],
  );
  await tx.execute(
    `INSERT INTO app.subscription_terms (tenant_id, subscription_id, dodo_payment_id, plan_key, interval_months,
        usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version, starts_at, ends_at, created_at)
      VALUES (app.current_tenant_id(), $1, $2, 'starter', 1, 1500, false, 300, 'starter-1', 1, $3, $4, $3)`,
    [String(subRow?.["id"]), payId, start, end],
  );
  return { orderId, subId };
}

async function seedActiveSubscription(
  database: Awaited<ReturnType<typeof createTwoAccountRpcApi>>["database"],
  dodo: Awaited<ReturnType<typeof startDodo>>,
  tenantId: TenantId,
  suffix: string,
) {
  const { orderId, subId } = await database.withTenant(tenantId, (tx) => insertSubRows(tx, suffix));
  dodo.records.subscriptions.set(subId, {
    subscription_id: subId,
    product_id: "starter-1",
    customer: { customer_id: `cus_${suffix}`, email: "buyer@example.com", name: "Buyer" },
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: start.toISOString(),
    next_billing_date: end.toISOString(),
    created_at: start.toISOString(),
    metadata: { order_id: orderId, tenant_id: tenantId },
  });
  return subId;
}

async function setupTwoAccounts() {
  const first = clerkFixture(origin, "active", "cancelfirst", "user_cancel_first");
  const second = clerkFixture(origin, "active", "cancelsecond", "user_cancel_second");
  const dodo = await startDodo();
  onTestFinished(dodo.close);
  const ctx = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    operationsTenantId: opsTenantId,
    billing: dodo.billing,
  });
  const firstSub = await seedActiveSubscription(ctx.database, dodo, ctx.firstAccount.tenantId, "first");
  const secondSub = await seedActiveSubscription(ctx.database, dodo, ctx.secondAccount.tenantId, "second");
  return { ...ctx, first, dodo, firstSub, secondSub };
}

test("cancel and undo routes require auth, count as writes, and only affect the signed-in tenant", async () => {
  const { api, first, secondAccount, dodo, firstSub, secondSub } = await setupTwoAccounts();
  expect([isPrivateRpcWritePath(cancelUrl), isPrivateRpcWritePath(undoUrl)]).toEqual([true, true]);
  const anonymous = await injectPrivateRpc(api, { url: cancelUrl, input: { requestKey: key(1) } });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const token = first.workspaceToken;
  const extra = await injectPrivateRpc(api, {
    url: cancelUrl,
    token,
    input: { requestKey: key(2), tenantId: secondAccount.tenantId },
  });
  expect(extra.statusCode).toBe(400);
  const cancelled = await injectPrivateRpc(api, { url: cancelUrl, token, input: { requestKey: key(3) } });
  expect([cancelled.statusCode, cancelled.headers["cache-control"], cancelled.json()]).toEqual([
    200,
    "no-store",
    { json: { status: "ok", state: "ending", periodEnd: end.toISOString() } },
  ]);
  expect(dodo.records.subscriptions.get(firstSub)?.cancel_at_next_billing_date).toBe(true);
  expect(dodo.records.subscriptions.get(secondSub)?.cancel_at_next_billing_date).toBe(false);
  const undone = await injectPrivateRpc(api, { url: undoUrl, token, input: { requestKey: key(4) } });
  expect([undone.statusCode, undone.json()]).toEqual([
    200,
    { json: { status: "ok", state: "active", periodEnd: end.toISOString() } },
  ]);
  expect(dodo.records.subscriptions.get(firstSub)?.cancel_at_next_billing_date).toBe(false);
}, 30_000);
