import type { Database, TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { lockAccount } from "./accounts.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import type { DodoPayment } from "./dodo-records.ts";
import { grantCredits } from "./ledger.ts";
import { orderTermsColumns, orderTermsSchema } from "./orders.ts";
import { upsertPendingPlanChangeRow } from "./pending-change-store.ts";
import {
  checkActiveUpgradeSubscription,
  refusePlanChange,
  resolveUpgradeOffer,
  type ActiveUpgradeSubscription,
  type MonthlyUpgradeChoice,
  type PlanChangeRefusal,
  type UpgradeOffer,
  type UpgradeOrderRow,
} from "./plan-change-types.ts";
import { readSubscriptionState, type AccountSubscriptionState } from "./subscription-state.ts";
import { insertSubscriptionTermRow, markOrderPaid, upsertPayment } from "./sync-store.ts";

const pendingStatusSchema = z.object({
  status: z.enum(["pending", "requires_action", "failed", "cancelled"]),
  action_url: z.string().nullable(),
});
const paymentIdRowSchema = z.object({ dodo_payment_id: z.string() });
const defaultUpgradeWindowMinutes = 60;

async function readKnownPaymentIds(tx: TenantTransaction, subscriptionId: string): Promise<Set<string>> {
  const rows = await tx.execute(
    "SELECT dodo_payment_id FROM app.subscription_terms WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1",
    [subscriptionId],
  );
  return new Set(rows.map((row) => paymentIdRowSchema.parse(row).dodo_payment_id));
}

export type PreparedUpgrade =
  | { status: "refused"; reason: PlanChangeRefusal }
  | { status: "action_required"; url: string }
  | { status: "already_paid"; order: UpgradeOrderRow }
  | { status: "ready"; order: UpgradeOrderRow; sub: ActiveUpgradeSubscription; knownPaymentIds: Set<string> };

async function resumeUpgradeOrder(
  tx: TenantTransaction,
  existingRow: unknown,
  input: { choice: MonthlyUpgradeChoice; subState: AccountSubscriptionState; requireAnnual: boolean },
): Promise<PreparedUpgrade> {
  const existing = orderTermsSchema.parse(existingRow);
  const sameChoice =
    existing.kind === "upgrade" &&
    existing.offer_key === input.choice.planKey &&
    existing.interval_months === input.choice.intervalMonths;
  if (!sameChoice) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["requestKey"] });
  if (existing.status === "paid") return { status: "already_paid", order: existing };
  if (existing.status === "closed") return refusePlanChange("payment_failed");
  const [pendingRow] = await tx.execute(
    `SELECT status, action_url FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id() AND order_id = $1 LIMIT 1`,
    [existing.id],
  );
  if (pendingRow !== undefined) {
    const pending = pendingStatusSchema.parse(pendingRow);
    if (pending.status === "requires_action" && pending.action_url !== null) {
      return { status: "action_required", url: pending.action_url };
    }
  }
  const active = checkActiveUpgradeSubscription(input.subState, { requireAnnual: input.requireAnnual });
  if ("status" in active) return active;
  return {
    status: "ready",
    order: existing,
    sub: active,
    knownPaymentIds: await readKnownPaymentIds(tx, active.subscriptionId),
  };
}

async function insertPendingUpgradeRow(
  tx: TenantTransaction,
  input: { subscriptionId: string; order: UpgradeOrderRow; offer: UpgradeOffer; now: Date },
): Promise<void> {
  const { subscriptionId, order, offer, now } = input;
  await upsertPendingPlanChangeRow(tx, {
    subscriptionId,
    orderId: order.id,
    kind: "upgrade",
    planKey: offer.planKey,
    intervalMonths: offer.intervalMonths,
    usdCents: offer.usdCents,
    taxIncluded: offer.taxIncluded,
    monthlyCredits: offer.monthlyCredits,
    productId: offer.productId,
    settingsVersion: offer.settingsVersion,
    effectiveAt: now,
    status: "pending",
    requestKey: order.dodo_request_key,
    now,
  });
}

async function insertUpgradeOrderAndPending(
  tx: TenantTransaction,
  input: { requestKey: string; active: ActiveUpgradeSubscription; offer: UpgradeOffer; now: Date },
): Promise<PreparedUpgrade> {
  const { requestKey, active, offer, now } = input;
  const [inserted] = await tx.execute(
    `INSERT INTO app.billing_orders
        (tenant_id, request_key, kind, offer_key, interval_months, valid_days, usd_cents, tax_included, credits,
          dodo_product_id, settings_version, created_at, expires_at)
      VALUES (app.current_tenant_id(), $1, 'upgrade', $2, $3, NULL, $4, $5, $6, $7, $8,
        $9::timestamptz, $9::timestamptz + make_interval(mins => $10::integer))
      RETURNING ${orderTermsColumns}`,
    [
      requestKey,
      offer.planKey,
      offer.intervalMonths,
      offer.usdCents,
      offer.taxIncluded,
      offer.monthlyCredits,
      offer.productId,
      offer.settingsVersion,
      now,
      defaultUpgradeWindowMinutes,
    ],
  );
  const order = orderTermsSchema.parse(inserted);
  await insertPendingUpgradeRow(tx, { subscriptionId: active.subscriptionId, order, offer, now });
  return {
    status: "ready",
    order,
    sub: active,
    knownPaymentIds: await readKnownPaymentIds(tx, active.subscriptionId),
  };
}

/** Creates or resumes an upgrade order and its pending plan-change row under the account lock. */
export async function prepareUpgradeOrder(
  tx: TenantTransaction,
  input: {
    choice: MonthlyUpgradeChoice;
    catalog: PlanCatalog;
    graceDays: number;
    now: Date;
    expectedKind: "upgrade_monthly" | "upgrade_annual";
  },
): Promise<PreparedUpgrade> {
  const requireAnnual = input.expectedKind === "upgrade_annual";
  await lockAccount(tx);
  const [existingRow] = await tx.execute(
    `SELECT ${orderTermsColumns} FROM app.billing_orders WHERE tenant_id = app.current_tenant_id() AND request_key = $1`,
    [input.choice.requestKey],
  );
  const subState = await readSubscriptionState(tx, { graceDays: input.graceDays, now: input.now });
  if (existingRow !== undefined) {
    return resumeUpgradeOrder(tx, existingRow, { choice: input.choice, subState, requireAnnual });
  }
  const active = checkActiveUpgradeSubscription(subState, { requireAnnual });
  if ("status" in active) return active;
  const offer = resolveUpgradeOffer(input.catalog, active, input.choice, input.expectedKind);
  if ("status" in offer) return offer;
  return insertUpgradeOrderAndPending(tx, { requestKey: input.choice.requestKey, active, offer, now: input.now });
}

/** Marks an upgrade order closed and its pending row failed after a payment failure. */
export async function recordFailedUpgrade(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  orderId: string,
  now: Date,
): Promise<void> {
  await database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    await tx.execute(
      `UPDATE app.pending_plan_changes SET status = 'failed', action_url = NULL, updated_at = $2
        WHERE tenant_id = app.current_tenant_id() AND order_id = $1`,
      [orderId, now],
    );
    await tx.execute(
      `UPDATE app.billing_orders SET status = 'closed', settled_at = COALESCE(settled_at, $2)
        WHERE tenant_id = app.current_tenant_id() AND id = $1`,
      [orderId, now],
    );
  });
}

/** Stores a 3DS/action-required link on the upgrade's pending change row. */
export async function recordActionRequiredUpgrade(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  orderId: string,
  input: { url: string; paymentId?: string; now: Date },
): Promise<void> {
  await database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    await tx.execute(
      `UPDATE app.pending_plan_changes
        SET status = 'requires_action', action_url = $2, dodo_payment_id = $3, updated_at = $4
        WHERE tenant_id = app.current_tenant_id() AND order_id = $1`,
      [orderId, input.url, input.paymentId ?? null, input.now],
    );
  });
}

/** Locks the account, marks the upgrade order paid, clears its pending row, and records the payment. */
export async function settleUpgradeOrderAndPayment(
  tx: TenantTransaction,
  orderId: string,
  payment: DodoPayment,
  now: Date,
): Promise<void> {
  await lockAccount(tx);
  await markOrderPaid(tx, orderId, now);
  await tx.execute(
    "DELETE FROM app.pending_plan_changes WHERE tenant_id = app.current_tenant_id() AND order_id = $1",
    [orderId],
  );
  await upsertPayment(tx, orderId, payment);
}

/** Grants upgrade credits once per payment when the credit window ends after `now`. */
export async function grantUpgradeCreditsIfActive(
  tx: TenantTransaction,
  input: { paymentId: string; credits: number; startsAt: Date; expiresAt: Date; now: Date },
): Promise<void> {
  if (input.credits <= 0 || input.expiresAt <= input.now) return;
  await grantCredits(
    tx,
    {
      source: "upgrade",
      key: input.paymentId,
      credits: input.credits,
      startsAt: input.startsAt,
      expiresAt: input.expiresAt,
      paymentId: input.paymentId,
    },
    input.now,
  );
}

/** Truncates any overlapping term at `startsAt` and inserts the upgraded term row once per payment ID. */
export async function insertUpgradeTerm(
  tx: TenantTransaction,
  input: {
    subscriptionId: string;
    paymentId: string;
    order: UpgradeOrderRow;
    intervalMonths: number;
    startsAt: Date;
    endsAt: Date;
    now: Date;
  },
): Promise<void> {
  const [alreadyRecorded] = await tx.execute(
    "SELECT 1 FROM app.subscription_terms WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1",
    [input.paymentId],
  );
  if (alreadyRecorded !== undefined) return;
  await tx.execute(
    `UPDATE app.subscription_terms SET ends_at = $2
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
        AND starts_at < $2 AND ends_at > $2`,
    [input.subscriptionId, input.startsAt],
  );
  await insertSubscriptionTermRow(tx, {
    subscriptionId: input.subscriptionId,
    paymentId: input.paymentId,
    planKey: input.order.offer_key,
    intervalMonths: input.intervalMonths,
    usdCents: input.order.usd_cents,
    taxIncluded: input.order.tax_included,
    monthlyCredits: input.order.credits,
    productId: input.order.dodo_product_id,
    settingsVersion: input.order.settings_version,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    now: input.now,
  });
}
