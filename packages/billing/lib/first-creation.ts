import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";

/** One durable claim across tabs, gated by the first subscription's confirmed recorded order. */
export async function claimFirstCreation(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  orderId: string,
): Promise<{ claimed: boolean }> {
  if (!z.uuid().safeParse(orderId).success) return { claimed: false };
  const rows = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.creation_guidance (tenant_id, user_id, dismissed, first_creation_opened)
      SELECT tenant.id, tenant.owner_user_id, false, true FROM app.tenants AS tenant
      WHERE tenant.id = app.current_tenant_id() AND EXISTS (
        SELECT 1 FROM app.billing_orders AS orders
        JOIN app.subscriptions AS subscription
          ON subscription.tenant_id = orders.tenant_id AND subscription.order_id = orders.id
        WHERE orders.tenant_id = tenant.id AND orders.id = $1 AND orders.status = 'paid' AND orders.kind = 'plan'
          AND subscription.id = (SELECT first.id FROM app.subscriptions AS first
            WHERE first.tenant_id = tenant.id ORDER BY first.created_at, first.id LIMIT 1)
      )
      ON CONFLICT (tenant_id) DO UPDATE SET first_creation_opened = true
        WHERE app.creation_guidance.first_creation_opened = false
      RETURNING tenant_id`,
      [orderId],
    ),
  );
  return { claimed: rows.length === 1 };
}
