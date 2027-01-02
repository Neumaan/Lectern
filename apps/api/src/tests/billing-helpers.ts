import { createOperations } from "@acme/billing";
import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import type { startDodo } from "../../../../tests/fakes/dodo.ts";

type FakeDodo = Awaited<ReturnType<typeof startDodo>>;

export async function insertStarterPlanOrder(params: {
  database: Database;
  tenantId: TenantId;
  now: Date;
  requestKey?: string;
  sessionId?: string;
  checkoutUrl?: string;
}): Promise<string> {
  const hasSession = params.sessionId !== undefined;
  const [row] = await params.database.withTenant(params.tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
    );
    if (hasSession) {
      return tx.execute(
        `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
            tax_included, credits, dodo_product_id, dodo_session_id, checkout_url, settings_version, created_at, expires_at)
          VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1',
            $2, $3, 1, $4::timestamptz, $4::timestamptz + interval '1 hour')
          RETURNING id`,
        [
          params.requestKey ?? "0199f0c0-0000-7000-8000-000000000900",
          params.sessionId,
          params.checkoutUrl ?? null,
          params.now,
        ],
      );
    }
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), COALESCE($1::uuid, gen_random_uuid()), 'plan', 'starter', 1, 1500,
          false, 300, 'starter-1', 1, $2::timestamptz, $2::timestamptz + interval '1 hour')
        RETURNING id`,
      [params.requestKey ?? null, params.now],
    );
  });
  return String(row?.["id"]);
}

export function seedDodoStarterRecords(params: {
  dodo: FakeDodo;
  tenantId: TenantId;
  orderId: string;
  subscriptionId: string;
  paymentId: string;
  customer: { customer_id: string; email: string; name: string };
  start: Date;
  end: Date;
  includeProductCart?: boolean;
}): void {
  const metadata = { order_id: params.orderId, tenant_id: params.tenantId };
  params.dodo.records.subscriptions.set(params.subscriptionId, {
    subscription_id: params.subscriptionId,
    product_id: "starter-1",
    customer: params.customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: params.start.toISOString(),
    next_billing_date: params.end.toISOString(),
    created_at: params.start.toISOString(),
    metadata,
  });
  params.dodo.records.payments.set(params.paymentId, {
    payment_id: params.paymentId,
    subscription_id: params.subscriptionId,
    ...(params.includeProductCart === false ? {} : { product_cart: [{ product_id: "starter-1", quantity: 1 }] }),
    customer: params.customer,
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: params.start.toISOString(),
    metadata,
    refunds: [],
    disputes: [],
  });
}

export async function syncDodoPayment(params: {
  database: Database;
  operationsTenantId: TenantId;
  dodo: FakeDodo;
  paymentId: string;
  now: Date;
}): Promise<void> {
  const ops = createOperations({
    database: params.database,
    operationsTenantId: params.operationsTenantId,
    dodo: params.dodo.options,
    deadlineMs: 5_000,
    now: () => params.now,
  });
  await ops.syncPurchase({ kind: "payment", id: params.paymentId });
}
