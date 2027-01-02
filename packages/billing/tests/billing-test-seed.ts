import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";

export type SeedOrderInput = {
  requestKey: string;
  kind?: "plan" | "pack" | "upgrade";
  offerKey?: string;
  intervalMonths?: number | null;
  validDays?: number | null;
  usdCents?: number;
  taxIncluded?: boolean;
  credits?: number;
  productId?: string;
  settingsVersion?: number;
  sessionId?: string | null;
  checkoutUrl?: string | null;
  status?: "open" | "paid" | "closed";
  customerId?: string | null;
  createdAt: Date;
};

function offerFields(input: SeedOrderInput, kind: "plan" | "pack" | "upgrade") {
  if (kind === "pack") return [input.offerKey ?? "small", null, input.validDays ?? 365];
  return [input.offerKey ?? "starter", input.intervalMonths ?? 1, null];
}

function priceFields(input: SeedOrderInput, kind: "plan" | "pack" | "upgrade") {
  return [
    input.usdCents ?? 1500,
    input.taxIncluded ?? false,
    input.credits ?? 300,
    input.productId ?? (kind === "pack" ? "pack-small" : "starter-1"),
  ];
}

function metaFields(input: SeedOrderInput) {
  return [input.settingsVersion ?? 1, input.sessionId ?? null, input.checkoutUrl ?? null, input.status ?? "open"];
}

function orderParams(input: SeedOrderInput) {
  const kind = input.kind ?? "plan";
  return [
    input.requestKey,
    kind,
    ...offerFields(input, kind),
    ...priceFields(input, kind),
    ...metaFields(input),
    input.createdAt,
  ];
}

/** Ensures a billing account row exists and inserts a billing_orders row, returning its id. */
export async function seedBillingOrderRow(tx: TenantTransaction, input: SeedOrderInput): Promise<string> {
  await tx.execute(
    `INSERT INTO app.billing_accounts (tenant_id, dodo_customer_id)
      VALUES (app.current_tenant_id(), $1)
      ON CONFLICT (tenant_id) DO UPDATE SET dodo_customer_id = COALESCE(EXCLUDED.dodo_customer_id, app.billing_accounts.dodo_customer_id)`,
    [input.customerId ?? null],
  );
  const [row] = await tx.execute<{ id: string }>(
    `INSERT INTO app.billing_orders (
        tenant_id, request_key, kind, offer_key, interval_months, valid_days, usd_cents, tax_included,
        credits, dodo_product_id, settings_version, dodo_session_id, checkout_url, status, created_at,
        expires_at, settled_at
      )
      VALUES (
        app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        $14::timestamptz, $14::timestamptz + interval '1 hour',
        CASE WHEN $13 = 'open' THEN NULL ELSE $14::timestamptz END
      )
      RETURNING id`,
    orderParams(input),
  );
  if (row === undefined) throw new Error("billing_orders insert returned no row");
  return String(row.id);
}

export type SeedPaymentInput = {
  paymentId: string;
  orderId: string;
  subscriptionId?: string | null;
  totalCents?: number;
  taxCents?: number | null;
  currency?: string;
  status?: string;
  refundStatus?: "partial" | "full" | null;
  disputeStatus?: string | null;
  chargedAt: Date;
};

/** Inserts a row into app.payments inside the active tenant transaction. */
export async function seedPaymentRow(tx: TenantTransaction, input: SeedPaymentInput): Promise<void> {
  await tx.execute(
    `INSERT INTO app.payments (
        tenant_id, dodo_payment_id, order_id, dodo_subscription_id, total_cents, tax_cents, currency,
        status, refund_status, dispute_status, charged_at
      )
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      input.paymentId,
      input.orderId,
      input.subscriptionId ?? null,
      input.totalCents ?? 1500,
      input.taxCents === undefined ? 0 : input.taxCents,
      input.currency ?? "USD",
      input.status ?? "succeeded",
      input.refundStatus ?? null,
      input.disputeStatus ?? null,
      input.chargedAt,
    ],
  );
}

type SeedSubRowInput = {
  orderId: string;
  dodoSubscriptionId: string;
  dodoStatus?: string;
  cancelAtPeriodEnd?: boolean;
  endedAt?: Date | null;
  createdAt: Date;
};

/** Inserts a row into app.subscriptions inside the active tenant transaction, returning its id. */
export async function seedSubscriptionRow(tx: TenantTransaction, input: SeedSubRowInput): Promise<string> {
  const [row] = await tx.execute<{ id: string }>(
    `INSERT INTO app.subscriptions (
        tenant_id, order_id, dodo_subscription_id, dodo_status, cancel_at_period_end, ended_at, created_at
      )
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6)
      RETURNING id`,
    [
      input.orderId,
      input.dodoSubscriptionId,
      input.dodoStatus ?? "active",
      input.cancelAtPeriodEnd ?? false,
      input.endedAt ?? null,
      input.createdAt,
    ],
  );
  if (row === undefined) throw new Error("subscriptions insert returned no row");
  return String(row.id);
}

type SeedTermRowInput = {
  subscriptionId: string;
  paymentId: string;
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded?: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion?: number;
  startsAt: Date;
  endsAt: Date;
  createdAt?: Date;
};

/** Inserts a row into app.subscription_terms inside the active tenant transaction. */
export async function seedTermRow(tx: TenantTransaction, input: SeedTermRowInput): Promise<void> {
  await tx.execute(
    `INSERT INTO app.subscription_terms (
        tenant_id, subscription_id, dodo_payment_id, plan_key, interval_months, usd_cents,
        tax_included, monthly_credits, dodo_product_id, settings_version, starts_at, ends_at, created_at
      )
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      input.subscriptionId,
      input.paymentId,
      input.planKey,
      input.intervalMonths,
      input.usdCents,
      input.taxIncluded ?? false,
      input.monthlyCredits,
      input.productId,
      input.settingsVersion ?? 1,
      input.startsAt,
      input.endsAt,
      input.createdAt ?? input.startsAt,
    ],
  );
}

export type SeedPendingRowInput = {
  subscriptionId: string;
  orderId?: string | null;
  kind: "upgrade" | "renewal" | "price_change";
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded?: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion: number;
  effectiveAt: Date;
  status: "pending" | "requires_action" | "failed" | "cancelled";
  requestKey?: string | null;
  actionUrl?: string | null;
  dodoPaymentId?: string | null;
  at: Date;
};

/** Inserts a row into app.pending_plan_changes inside the active tenant transaction. */
export async function seedPendingChangeTx(tx: TenantTransaction, input: SeedPendingRowInput): Promise<void> {
  await tx.execute(
    `INSERT INTO app.pending_plan_changes (
        tenant_id, subscription_id, order_id, kind, target_plan_key, target_interval_months,
        target_usd_cents, target_tax_included, target_monthly_credits, target_dodo_product_id,
        target_settings_version, effective_at, status, dodo_request_key, action_url, dodo_payment_id,
        created_at, updated_at
      )
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $16)`,
    [
      input.subscriptionId,
      input.orderId ?? null,
      input.kind,
      input.planKey,
      input.intervalMonths,
      input.usdCents,
      input.taxIncluded ?? false,
      input.monthlyCredits,
      input.productId,
      input.settingsVersion,
      input.effectiveAt,
      input.status,
      input.requestKey ?? crypto.randomUUID(),
      input.actionUrl ?? null,
      input.dodoPaymentId ?? null,
      input.at,
    ],
  );
}

/** Inserts an idempotent email message row for billing notice tests. */
export async function queueEmailRow(
  tx: TenantTransaction,
  message: { key: string; notice: string; values: Record<string, unknown> },
  at: Date,
): Promise<boolean> {
  const inserted = await tx.execute(
    `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", next_attempt_at, created_at)
      VALUES (app.current_tenant_id(), $1, $2, $3::jsonb, $4, $4)
      ON CONFLICT (tenant_id, message_key) DO NOTHING
      RETURNING id`,
    [message.key, message.notice, JSON.stringify(message.values), at],
  );
  return inserted.length > 0;
}

/** Reads queued email_messages rows ordered deterministically for one tenant. */
export function readEmailRows(database: Pick<Database, "withTenant">, tenantId: TenantId) {
  return database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT message_key, notice, "values"
        FROM app.email_messages
        WHERE tenant_id = app.current_tenant_id()
        ORDER BY created_at, message_key`,
    ),
  );
}

/** Convenience wrapper that opens a tenant transaction and inserts a billing_orders row. */
export function seedBillingOrder(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: SeedOrderInput,
): Promise<string> {
  return database.withTenant(tenantId, (tx) => seedBillingOrderRow(tx, input));
}
