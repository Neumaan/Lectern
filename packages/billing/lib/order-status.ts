import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import type { CheckoutSession } from "./checkout-session.ts";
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
  checkoutUrl?: string;
  priceChanged?: boolean;
  recordedTerms?: { usdCents: number; taxIncluded: boolean; monthlyCredits: number };
  initialSubscription?: boolean;
  failureReason?: "failed" | "cancelled" | "expired";
};

export type OrderStatusOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  readSession?: ((sessionId: string) => Promise<CheckoutSession | undefined>) | undefined;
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
  dodo_session_id: z.string().nullable(),
  checkout_url: z.string().nullable(),
  initial_subscription: z.boolean().nullable(),
  dodo_customer_id: z.string().nullable(),
  dodo_payment_id: z.string().nullable(),
  payment_subscription_id: z.string().nullable(),
  payment_status: z.string().nullable(),
  dodo_subscription_id: z.string().nullable(),
});
type OrderStatusRow = z.infer<typeof orderStatusRowSchema>;

const orderStatusSql = `
  SELECT o.id, o.kind, o.offer_key, o.interval_months, o.status, o.expires_at, o.dodo_session_id, o.checkout_url,
      (s.id = (SELECT first.id FROM app.subscriptions AS first WHERE first.tenant_id = o.tenant_id ORDER BY first.created_at, first.id LIMIT 1)) AS initial_subscription,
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
      SELECT id, dodo_subscription_id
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

function statusOf(row: OrderStatusRow): OrderStatus["status"] {
  if (row.status === "paid") return "confirmed";
  if (row.status === "closed") return "failed";
  if (row.payment_status === "failed" || row.payment_status === "cancelled") return "failed";
  return "pending";
}

/** Projects only customer-safe order status fields; product IDs, prices, cost, margin and emails stay server-side. */
function toOrderStatus(row: OrderStatusRow): OrderStatus {
  const base: OrderStatus = {
    orderId: row.id,
    status: statusOf(row),
    kind: row.kind,
    ...(row.payment_status === "failed" || row.payment_status === "cancelled"
      ? { failureReason: row.payment_status }
      : {}),
    ...(row.status === "paid" && row.kind === "plan" && row.initial_subscription === true
      ? { initialSubscription: true }
      : {}),
  };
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

type VerifiedSession = { target?: SyncTarget; checkoutUrl?: string; expired?: boolean };

async function verifySavedSession(
  options: OrderStatusOptions,
  tenantId: TenantId,
  row: OrderStatusRow,
): Promise<VerifiedSession> {
  if (row.dodo_session_id === null || options.readSession === undefined) return {};
  const session = await options.readSession(row.dodo_session_id);
  if (session === undefined) return {};
  if (session.paymentId !== undefined) return { target: { kind: "payment" as const, id: session.paymentId } };
  // A session deadline never settles a payment already recorded locally or reported by Dodo.
  if (row.dodo_payment_id !== null || session.paymentStatus !== undefined) return {};
  if (session.expiresAt.getTime() > options.now().getTime()) {
    return row.checkout_url === null ? {} : { checkoutUrl: row.checkout_url };
  }
  await options.database.withTenant(tenantId, (tx) =>
    tx.execute(
      `UPDATE app.billing_orders AS o SET status = 'closed', settled_at = $2
      WHERE o.tenant_id = app.current_tenant_id() AND o.id = $1 AND o.status = 'open'
      AND NOT EXISTS (SELECT 1 FROM app.payments AS p WHERE p.tenant_id = o.tenant_id AND p.order_id = o.id)`,
      [row.id, options.now()],
    ),
  );
  return { expired: true };
}

function requeryOrder(options: OrderStatusOptions, tenantId: TenantId, orderId: string) {
  return options.database.withTenant(tenantId, (tx) => queryOrderRow(tx, orderId));
}

function resolveOpenSyncTarget(
  options: OrderStatusOptions,
  tenantId: TenantId,
  row: OrderStatusRow,
  known: SyncTarget | undefined,
): Promise<SyncTarget | undefined> {
  if (known !== undefined || options.syncPurchase === undefined) return Promise.resolve(known);
  return resolveMissingWebhookTarget(options, row, tenantId);
}

async function refreshOpenOrder(
  options: OrderStatusOptions,
  tenantId: TenantId,
  orderId: string,
  initial: OrderStatusRow,
): Promise<{ row: OrderStatusRow | undefined; session: VerifiedSession }> {
  const known = syncTargetOf(initial);
  const session = known === undefined ? await verifySavedSession(options, tenantId, initial) : {};
  const target = await resolveOpenSyncTarget(options, tenantId, initial, known ?? session.target);
  const current =
    options.readSession === undefined ? initial : ((await requeryOrder(options, tenantId, orderId)) ?? initial);
  if (target === undefined || options.syncPurchase === undefined) return { row: current, session };
  await options.syncPurchase(target);
  return { row: await requeryOrder(options, tenantId, orderId), session };
}

function withSessionDetails(result: OrderStatus, session: VerifiedSession): OrderStatus {
  if (result.status === "failed" && session.expired) return { ...result, failureReason: "expired" };
  if (result.status === "pending" && session.checkoutUrl !== undefined) {
    return { ...result, checkoutUrl: session.checkoutUrl };
  }
  return result;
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
  const initial = await requeryOrder(options, tenantId, parsedId.data);
  if (initial === undefined) return undefined;
  if (initial.status !== "open") return toOrderStatus(initial);
  const { row, session } = await refreshOpenOrder(options, tenantId, parsedId.data, initial);
  if (row === undefined) return undefined;
  return withSessionDetails(toOrderStatus(row), session);
}

/** An account's unresolved checkout survives leaving the return page. */
export async function readPendingPayment(
  options: OrderStatusOptions,
  tenantId: TenantId,
): Promise<OrderStatus | undefined> {
  const rows = await options.database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT id FROM app.billing_orders WHERE tenant_id = app.current_tenant_id() AND status = 'open' ORDER BY created_at DESC, id DESC`,
    ),
  );
  for (const row of rows) {
    const { id } = z.object({ id: z.uuid() }).parse(row);
    const status = await readOrderStatus(options, tenantId, id);
    if (status?.status === "pending") return status;
  }
  return undefined;
}
