import type { TenantTransaction } from "@acme/db";
import { UpstreamFailure } from "@acme/errors";
import { z } from "zod";
import type { PlanCatalog } from "./catalog-types.ts";
import {
  pendingPlanChangeColumns,
  pendingPlanChangeSchema,
  readPendingChangeForSub,
  type PendingPlanChangeRow,
} from "./pending-change-store.ts";
import {
  checkActiveUpgradeSubscription,
  classifyPlanChange,
  findCatalogOffer,
  type PlanTerm,
} from "./plan-change-types.ts";
import type { AccountSubscriptionState } from "./subscription-state.ts";

/** Public-safe view of a scheduled renewal or price change. Contains no Dodo product ID or request key. */
export type PendingRenewalChange = {
  kind: "renewal" | "price_change";
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  effectiveAt: string;
  status: "pending" | "failed";
  droppedOnFailure: boolean;
};

export type RenewalChangeRefusal =
  | "unavailable"
  | "not_available"
  | "no_subscription"
  | "ended"
  | "in_grace"
  | "cancellation_set"
  | "same_plan"
  | "not_renewal_change";

export type RenewalOffer = {
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion: number;
};

export type ActiveRenewalSubscription = {
  subscriptionId: string;
  dodoSubscriptionId: string;
  planKey: string;
  intervalMonths: number;
  monthlyCredits: number;
  periodEnd: Date;
};

const pendingColumnsAliased = `p.id, p.subscription_id, p.kind, p.target_plan_key, p.target_interval_months,
  p.target_usd_cents, p.target_tax_included, p.target_monthly_credits, p.target_dodo_product_id,
  p.target_settings_version, p.effective_at, p.status, p.dodo_request_key, p.created_at, p.updated_at`;

const removableRowSchema = pendingPlanChangeSchema.extend({ dodo_subscription_id: z.string() });

export function refuseRenewal(reason: RenewalChangeRefusal): { status: "refused"; reason: RenewalChangeRefusal } {
  return { status: "refused", reason };
}

export function toPublicPending(row: PendingPlanChangeRow): PendingRenewalChange | undefined {
  if (row.kind === "upgrade" || (row.status !== "pending" && row.status !== "failed")) return undefined;
  return {
    kind: row.kind,
    planKey: row.target_plan_key,
    intervalMonths: row.target_interval_months,
    usdCents: row.target_usd_cents,
    taxIncluded: row.target_tax_included,
    monthlyCredits: row.target_monthly_credits,
    effectiveAt: row.effective_at.toISOString(),
    status: row.status,
    droppedOnFailure: row.status === "failed",
  };
}

export function checkSchedulableSubscription(
  sub: AccountSubscriptionState,
): ActiveRenewalSubscription | { status: "refused"; reason: RenewalChangeRefusal } {
  const active = checkActiveUpgradeSubscription(sub);
  if ("status" in active) {
    if (
      active.reason === "not_upgrade" ||
      active.reason === "sales_closed" ||
      active.reason === "payment_failed"
    ) {
      return refuseRenewal("no_subscription");
    }
    return refuseRenewal(active.reason);
  }
  return sub.periodEnd === undefined ? refuseRenewal("no_subscription") : { ...active, periodEnd: sub.periodEnd };
}

export function resolveRenewalOffer(
  catalog: PlanCatalog,
  current: PlanTerm,
  choice: { planKey: string; intervalMonths: number },
): RenewalOffer | { status: "refused"; reason: RenewalChangeRefusal } {
  const offer = findCatalogOffer(catalog, { ...choice, requireVisible: true });
  if (offer?.productId === undefined) return refuseRenewal("not_available");
  const classification = classifyPlanChange(current, offer);
  if (classification === "same") return refuseRenewal("same_plan");
  if (classification !== "renewal") return refuseRenewal("not_renewal_change");
  return { ...offer, productId: offer.productId };
}

export function refreshOfferFromCatalog(catalog: PlanCatalog, row: PendingPlanChangeRow): RenewalOffer {
  const offer = findCatalogOffer(catalog, {
    planKey: row.target_plan_key,
    intervalMonths: row.target_interval_months,
    requireVisible: false,
  });
  if (offer?.productId !== undefined) return { ...offer, productId: offer.productId };
  return {
    planKey: row.target_plan_key,
    intervalMonths: row.target_interval_months,
    usdCents: row.target_usd_cents,
    taxIncluded: row.target_tax_included,
    monthlyCredits: row.target_monthly_credits,
    productId: row.target_dodo_product_id,
    settingsVersion: row.target_settings_version,
  };
}

export function parsePendingResult(row: unknown): PendingRenewalChange {
  const pending = toPublicPending(pendingPlanChangeSchema.parse(row));
  if (pending === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  return pending;
}

export function idempotencyKeyForRow(row: PendingPlanChangeRow): string {
  const prefix = row.kind === "price_change" ? "price-change" : "renewal";
  return `${prefix}-${row.subscription_id}-${row.dodo_request_key ?? row.id}`;
}

/** Reads the account's current pending renewal or price change without exposing internal IDs. */
export async function readPendingChange(tx: TenantTransaction): Promise<PendingRenewalChange | undefined> {
  const [row] = await tx.execute(
    `SELECT ${pendingPlanChangeColumns} FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id()
        AND kind IN ('renewal', 'price_change')
        AND status IN ('pending', 'failed')
      ORDER BY updated_at DESC LIMIT 1`,
  );
  return row === undefined ? undefined : toPublicPending(pendingPlanChangeSchema.parse(row));
}

/** Marks a scheduled renewal or price change as dropped after a renewal payment fails. */
export async function markPendingChangeDroppedOnFailure(
  tx: TenantTransaction,
  subscriptionId: string,
  now: Date,
): Promise<boolean> {
  const rows = await tx.execute(
    `UPDATE app.pending_plan_changes
      SET status = 'failed', action_url = NULL, updated_at = GREATEST(updated_at, $2)
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
        AND kind IN ('renewal', 'price_change') AND status = 'pending'
      RETURNING id`,
    [subscriptionId, now],
  );
  return rows.length > 0;
}

export async function readRemovablePendingChange(tx: TenantTransaction) {
  const [row] = await tx.execute(
    `SELECT ${pendingColumnsAliased}, s.dodo_subscription_id
      FROM app.pending_plan_changes AS p
      JOIN app.subscriptions AS s ON s.tenant_id = p.tenant_id AND s.id = p.subscription_id
      WHERE p.tenant_id = app.current_tenant_id() AND p.kind IN ('renewal', 'price_change')
      LIMIT 1`,
  );
  if (row === undefined) return undefined;
  const pending = removableRowSchema.parse(row);
  return {
    id: pending.id,
    subscriptionId: pending.subscription_id,
    dodoSubscriptionId: pending.dodo_subscription_id,
    requestKey: pending.dodo_request_key,
  };
}

export async function readDroppedPendingChange(tx: TenantTransaction, subscriptionId: string) {
  const [row] = await tx.execute(
    `SELECT ${pendingPlanChangeColumns} FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
        AND kind IN ('renewal', 'price_change') AND status = 'failed'
      LIMIT 1`,
    [subscriptionId],
  );
  return row === undefined ? undefined : pendingPlanChangeSchema.parse(row);
}

export async function deletePendingIfUnchanged(
  tx: TenantTransaction,
  target: { id: string; subscriptionId: string; requestKey: string | null },
) {
  const deleted = await tx.execute(
    `DELETE FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id() AND id = $1
        AND dodo_request_key = $2 AND kind IN ('renewal', 'price_change')
      RETURNING id`,
    [target.id, target.requestKey],
  );
  if (deleted.length > 0) return { removed: true as const };
  return { removed: false as const, replacement: await readPendingChangeForSub(tx, target.subscriptionId) };
}
