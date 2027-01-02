import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";

/** Real persisted subscription facts for account API tests, without replacing billing code. */
export async function seedBriefSubscriber(database: Database, tenantId: TenantId) {
  await database.withTenant(tenantId, async (tx) => {
    await tx.execute("INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id())");
    const [order] = await tx.execute<{ id: string }>(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months,
        usd_cents, tax_included, credits, dodo_product_id, settings_version, status,
        created_at, expires_at, settled_at)
       VALUES (app.current_tenant_id(), '0199f0c0-0000-7000-8000-000000000401', 'plan', 'starter', 1,
        1500, false, 300, 'starter-1', 1, 'paid',
        '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', '2026-01-01T00:00:00.000Z') RETURNING id`,
    );
    if (order === undefined) throw new Error("Expected the paid order");
    await tx.execute(
      `INSERT INTO app.payments (tenant_id, dodo_payment_id, order_id, dodo_subscription_id,
        total_cents, currency, status, charged_at)
       VALUES (app.current_tenant_id(), 'pay_brief', $1, 'sub_brief', 1500, 'USD', 'succeeded', '2026-01-01T00:00:00.000Z')`,
      [order.id],
    );
    const [subscription] = await tx.execute<{ id: string }>(
      `INSERT INTO app.subscriptions (tenant_id, order_id, dodo_subscription_id, dodo_status,
        cancel_at_period_end, created_at)
       VALUES (app.current_tenant_id(), $1, 'sub_brief', 'active', false, '2026-01-01T00:00:00.000Z') RETURNING id`,
      [order.id],
    );
    if (subscription === undefined) throw new Error("Expected the active subscription");
    await tx.execute(
      `INSERT INTO app.subscription_terms (tenant_id, subscription_id, dodo_payment_id, plan_key,
        interval_months, usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version,
        starts_at, ends_at, created_at)
       VALUES (app.current_tenant_id(), $1, 'pay_brief', 'starter', 1, 1500, false, 300, 'starter-1', 1,
        '2026-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      [subscription.id],
    );
  });
}
