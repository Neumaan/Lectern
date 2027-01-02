import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import type { DodoPayment } from "./dodo-records.ts";
import { bigintSchema } from "./pricing.ts";
import type { SyncTarget } from "./sync.ts";

export type OrderStatus = {
  orderId: string;
  status: "pending" | "confirmed" | "failed";
  kind: "plan" | "pack" | "upgrade";
  planKey?: string;
  intervalMonths?: number;
  packKey?: string;
};

export type OrderStatusOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  /** Optional sync callback used to refresh an open order from Dodo when a payment or subscription ID exists. */
  syncPurchase?: ((target: SyncTarget) => Promise<unknown>) | undefined;
  /** Optional lookup used to recover a missing webhook when an open order has no local payment or subscription yet. */
  listCustomerPayments?: ((customerId: string, signal: AbortSignal) => Promise<DodoPayment[]>) | undefined;
  /** Optional timeout (ms) for `listCustomerPayments`. Defaults to 5_000. */
  deadlineMs?: number | undefined;
};

const orderIdSchema = z.uuid();

const orderStatusRowSchema = z.object({
  id: z.string(),
  kind: z.enum(["plan", "pack", "upgrade"]),
  offer_key: z.string(),
  interval_months: bigintSchema.nullable(),
  status: z.enum(["open", "paid", "closed"]),
  expires_at: z.date(),
  dodo_customer_id: z.string().nullable(),
  dodo_payment_id: z.string().nullable(),
  payment_subscription_id: z.string().nullable(),
  payment_status: z.string().nullable(),
  dodo_subscription_id: z.string().nullable(),
});
type OrderStatusRow = z.infer<typeof orderStatusRowSchema>;

const orderStatusSql = `
  SELECT o.id, o.kind, o.offer_key, o.interval_months, o.status, o.expires_at,
      a.dodo_customer_id,
      p.dodo_payment_id, p.dodo_subscription_id AS payment_subscription_id, p.status AS payment_status,
      s.dodo_subscription_id
    FROM app.billing_orders AS o
    LEFT JOIN app.billing_accounts AS a
      ON a.tenant_id = o.tenant_id
    LEFT JOIN LATERAL (
      SELECT dodo_payment_id, dodo_subscription_id, status
        FROM app.payments
        WHERE tenant_id = o.tenant_id AND order_id = o.id
        ORDER BY (status = 'succeeded') DESC, charged_at DESC
        LIMIT 1
    ) AS p ON true
    LEFT JOIN LATERAL (
      SELECT dodo_subscription_id
        FROM app.subscriptions
        WHERE tenant_id = o.tenant_id AND order_id = o.id
        ORDER BY (ended_at IS NULL) DESC, created_at DESC
        LIMIT 1
    ) AS s ON true
    WHERE o.tenant_id = app.current_tenant_id() AND o.id = $1`;

async function queryOrderRow(tx: TenantTransaction, orderId: string): Promise<OrderStatusRow | undefined> {
  const [row] = await tx.execute(orderStatusSql, [orderId]);
  return row === undefined ? undefined : orderStatusRowSchema.parse(row);
}

function syncTargetOf(row: OrderStatusRow): SyncTarget | undefined {
  if (row.dodo_payment_id !== null) return { kind: "payment", id: row.dodo_payment_id };
  if (row.payment_subscription_id !== null) {
    return { kind: "subscription", id: row.payment_subscription_id };
  }
  if (row.dodo_subscription_id !== null) return { kind: "subscription", id: row.dodo_subscription_id };
  return undefined;
}

function statusOf(row: OrderStatusRow, now: Date): OrderStatus["status"] {
  if (row.status === "paid") return "confirmed";
  if (row.status === "closed") return "failed";
  if (row.payment_status === "failed" || row.payment_status === "cancelled") return "failed";
  if (now.getTime() >= row.expires_at.getTime()) return "failed";
  return "pending";
}

/** Projects only customer-safe order status fields; product IDs, prices, cost, margin and emails stay server-side. */
function toOrderStatus(row: OrderStatusRow, now: Date): OrderStatus {
  const base: OrderStatus = { orderId: row.id, status: statusOf(row, now), kind: row.kind };
  if (row.kind === "pack") return { ...base, packKey: row.offer_key };
  return {
    ...base,
    planKey: row.offer_key,
    ...(row.interval_months !== null ? { intervalMonths: row.interval_months } : {}),
  };
}

async function resolveMissingWebhookTarget(
  options: OrderStatusOptions,
  row: OrderStatusRow,
  tenantId: TenantId,
): Promise<SyncTarget | undefined> {
  if (options.listCustomerPayments === undefined || row.dodo_customer_id === null) return undefined;
  const payments = await options.listCustomerPayments(
    row.dodo_customer_id,
    AbortSignal.timeout(options.deadlineMs ?? 5_000),
  );
  const matching = payments
    .filter((payment) => payment.reference?.tenantId === tenantId && payment.reference.orderId === row.id)
    .toSorted((a, b) => a.chargedAt.getTime() - b.chargedAt.getTime());
  const chosen = matching.findLast((payment) => payment.status === "succeeded") ?? matching.at(-1);
  return chosen === undefined ? undefined : { kind: "payment", id: chosen.paymentId };
}

/**
 * Reads one order inside the caller's tenant context and refreshes it from Dodo when still open with a known
 * payment or subscription reference (or by listing customer payments when the webhook never arrived).
 * Returns `undefined` when missing or owned by another tenant.
 */
export async function readOrderStatus(
  options: OrderStatusOptions,
  tenantId: TenantId,
  orderId: string,
): Promise<OrderStatus | undefined> {
  const parsedId = orderIdSchema.safeParse(orderId);
  if (!parsedId.success) return undefined;
  const initial = await options.database.withTenant(tenantId, (tx) => queryOrderRow(tx, parsedId.data));
  if (initial === undefined) return undefined;
  let current = initial;
  let target = initial.status === "open" ? syncTargetOf(initial) : undefined;
  if (target === undefined && initial.status === "open" && options.syncPurchase !== undefined) {
    target = await resolveMissingWebhookTarget(options, initial, tenantId);
  }
  if (target !== undefined && options.syncPurchase !== undefined) {
    await options.syncPurchase(target);
    const refreshed = await options.database.withTenant(tenantId, (tx) => queryOrderRow(tx, parsedId.data));
    if (refreshed === undefined) return undefined;
    current = refreshed;
  }
  return toOrderStatus(current, options.now());
}
