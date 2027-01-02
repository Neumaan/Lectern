import { privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const origin = "https://app.example.test";
const overviewUrl = "/private/rpc/billing/overview";
const seededAt = new Date("2027-01-10T09:00:00.000Z");

async function seedPendingPlanChange(database: Pick<Database, "withTenant">, tenantId: TenantId) {
  return database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
    );
    const [orderRow] = await tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, status, created_at, expires_at, settled_at)
        VALUES (app.current_tenant_id(), '0199f0c0-0000-7000-8000-000000000401', 'plan', 'starter', 1, 1500,
          false, 300, 'starter-1', 1, 'paid', $1::timestamptz, $1::timestamptz + interval '1 hour', $1::timestamptz)
        RETURNING id`,
      [seededAt],
    );
    const orderId = String(orderRow?.["id"]);
    const [subRow] = await tx.execute(
      `INSERT INTO app.subscriptions (tenant_id, order_id, dodo_subscription_id, dodo_status,
          cancel_at_period_end, created_at)
        VALUES (app.current_tenant_id(), $1, $2, 'active', false, $3)
        RETURNING id`,
      [orderId, `sub_${tenantId.slice(-8)}`, seededAt],
    );
    const subscriptionId = String(subRow?.["id"]);
    await tx.execute(
      `INSERT INTO app.pending_plan_changes
          (tenant_id, subscription_id, order_id, kind, target_plan_key, target_interval_months,
            target_usd_cents, target_tax_included, target_monthly_credits, target_dodo_product_id,
            target_settings_version, effective_at, status, created_at, updated_at)
        VALUES (app.current_tenant_id(), $1, NULL, 'price_change', 'starter', 1, 1700, false, 300,
          'starter-1-v2', 2, $2::timestamptz + interval '1 month', 'pending', $2::timestamptz, $2::timestamptz)`,
      [subscriptionId, seededAt],
    );
    return subscriptionId;
  });
}

test("pending_plan_changes rows are isolated per tenant under the application role", async () => {
  const first = clerkFixture(origin, "active", "upgradefirst", "user_upgrade_first");
  const second = clerkFixture(origin, "active", "upgradesecond", "user_upgrade_second");
  const { api, database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
  });

  const firstSubId = await seedPendingPlanChange(database, firstAccount.tenantId);

  const secondRead = await database.withTenant(secondAccount.tenantId, (tx) =>
    tx.execute("SELECT id, subscription_id, target_plan_key FROM app.pending_plan_changes"),
  );
  expect(secondRead).toEqual([]);

  const secondDelete = await database.withTenant(secondAccount.tenantId, (tx) =>
    tx.execute("DELETE FROM app.pending_plan_changes WHERE subscription_id = $1 RETURNING id", [firstSubId]),
  );
  expect(secondDelete).toEqual([]);

  const firstRead = await database.withTenant(firstAccount.tenantId, (tx) =>
    tx.execute("SELECT subscription_id, kind, target_plan_key, status FROM app.pending_plan_changes"),
  );
  expect(firstRead).toEqual([
    { subscription_id: firstSubId, kind: "price_change", target_plan_key: "starter", status: "pending" },
  ]);

  // Private billing endpoints refuse unauthenticated requests and foreign tenantId overrides.
  const anonymous = await injectPrivateRpc(api, { url: overviewUrl });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const crossTenant = await injectPrivateRpc(api, {
    url: overviewUrl,
    token: first.workspaceToken,
    input: { tenantId: secondAccount.tenantId },
  });
  expect(crossTenant.statusCode).toBe(400);
}, 30_000);
