import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { bigintSchema } from "./pricing.ts";

export const pendingPlanChangeColumns = `id, subscription_id, kind, target_plan_key, target_interval_months,
  target_usd_cents, target_tax_included, target_monthly_credits, target_dodo_product_id, target_settings_version,
  effective_at, status, dodo_request_key, created_at, updated_at`;

export const pendingPlanChangeSchema = z.object({
  id: z.string(),
  subscription_id: z.string(),
  kind: z.enum(["upgrade", "renewal", "price_change"]),
  target_plan_key: z.string(),
  target_interval_months: bigintSchema,
  target_usd_cents: bigintSchema,
  target_tax_included: z.boolean(),
  target_monthly_credits: bigintSchema,
  target_dodo_product_id: z.string(),
  target_settings_version: bigintSchema,
  effective_at: z.date(),
  status: z.enum(["pending", "requires_action", "failed", "cancelled"]),
  dodo_request_key: z.string().nullable(),
  created_at: z.date(),
  updated_at: z.date(),
});
export type PendingPlanChangeRow = z.infer<typeof pendingPlanChangeSchema>;

export async function readPendingChangeForSub(
  tx: TenantTransaction,
  subscriptionId: string,
): Promise<PendingPlanChangeRow | undefined> {
  const [row] = await tx.execute(
    `SELECT ${pendingPlanChangeColumns} FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1`,
    [subscriptionId],
  );
  return row === undefined ? undefined : pendingPlanChangeSchema.parse(row);
}

export async function deletePendingChangeById(tx: TenantTransaction, id: string): Promise<void> {
  await tx.execute("DELETE FROM app.pending_plan_changes WHERE tenant_id = app.current_tenant_id() AND id = $1", [
    id,
  ]);
}

export async function updatePendingCreditsOnly(
  tx: TenantTransaction,
  input: { id: string; monthlyCredits: number; settingsVersion: number; now: Date },
): Promise<void> {
  await tx.execute(
    `UPDATE app.pending_plan_changes
      SET target_monthly_credits = $2, target_settings_version = $3,
          updated_at = GREATEST(updated_at, $4::timestamptz)
      WHERE tenant_id = app.current_tenant_id() AND id = $1`,
    [input.id, input.monthlyCredits, input.settingsVersion, input.now],
  );
}

export type UpdatePendingRenewalTargetInput = {
  id: string;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion: number;
  effectiveAt: Date;
  requestKey: string;
  now: Date;
  expectedStatus?: "failed";
  expectedRequestKey?: string | null;
  returning?: string;
};

export async function updatePendingRenewalTarget(tx: TenantTransaction, input: UpdatePendingRenewalTargetInput) {
  const whereExtra = input.expectedStatus !== undefined ? " AND status = $10 AND dodo_request_key = $11" : "";
  const returningClause = input.returning === undefined ? "" : ` RETURNING ${input.returning}`;
  const params = [
    input.id,
    input.usdCents,
    input.taxIncluded,
    input.monthlyCredits,
    input.productId,
    input.settingsVersion,
    input.effectiveAt,
    input.requestKey,
    input.now,
    ...(input.expectedStatus !== undefined ? [input.expectedStatus, input.expectedRequestKey ?? null] : []),
  ];
  return tx.execute(
    `UPDATE app.pending_plan_changes
      SET target_usd_cents = $2, target_tax_included = $3, target_monthly_credits = $4,
          target_dodo_product_id = $5, target_settings_version = $6, effective_at = $7,
          status = 'pending', action_url = NULL, dodo_request_key = $8,
          updated_at = GREATEST(updated_at, $9::timestamptz)
      WHERE tenant_id = app.current_tenant_id() AND id = $1${whereExtra}${returningClause}`,
    params,
  );
}

export type UpsertPendingPlanChangeInput = {
  subscriptionId: string;
  orderId: string | null;
  kind: "upgrade" | "renewal" | "price_change";
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion: number;
  effectiveAt: Date;
  status: "pending" | "requires_action" | "failed" | "cancelled";
  requestKey: string;
  now: Date;
  returning?: string;
};

/** Inserts or replaces the single pending plan change row for a subscription. */
export function upsertPendingPlanChangeRow(tx: TenantTransaction, input: UpsertPendingPlanChangeInput) {
  const returningClause = input.returning === undefined ? "" : `RETURNING ${input.returning}`;
  return tx.execute(
    `INSERT INTO app.pending_plan_changes
        (tenant_id, subscription_id, order_id, kind, target_plan_key, target_interval_months,
          target_usd_cents, target_tax_included, target_monthly_credits, target_dodo_product_id,
          target_settings_version, effective_at, status, dodo_request_key, action_url, dodo_payment_id,
          created_at, updated_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
        NULL, NULL, $14, $14)
      ON CONFLICT (tenant_id, subscription_id) DO UPDATE SET
        order_id = EXCLUDED.order_id, kind = EXCLUDED.kind,
        target_plan_key = EXCLUDED.target_plan_key, target_interval_months = EXCLUDED.target_interval_months,
        target_usd_cents = EXCLUDED.target_usd_cents, target_tax_included = EXCLUDED.target_tax_included,
        target_monthly_credits = EXCLUDED.target_monthly_credits,
        target_dodo_product_id = EXCLUDED.target_dodo_product_id,
        target_settings_version = EXCLUDED.target_settings_version,
        effective_at = EXCLUDED.effective_at, status = EXCLUDED.status,
        dodo_request_key = EXCLUDED.dodo_request_key, action_url = NULL, dodo_payment_id = NULL,
        updated_at = GREATEST(app.pending_plan_changes.updated_at, EXCLUDED.updated_at)
      ${returningClause}`,
    [
      input.subscriptionId,
      input.orderId,
      input.kind,
      input.planKey,
      input.intervalMonths,
      input.usdCents,
      input.taxIncluded,
      input.monthlyCredits,
      input.productId,
      input.settingsVersion,
      input.effectiveAt,
      input.status,
      input.requestKey,
      input.now,
    ],
  );
}
