import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { addUtcMonths, creditMonthEnd, creditMonthIndex } from "./access.ts";
import { bigintSchema } from "./pricing.ts";

/** Dodo's minimum USD charge (in cents) before tax for an immediate prorated plan change. */
export const defaultMinimumChargeCents = 50;

export type ProratedCreditDeltaInput = {
  currentMonthlyCredits: number;
  targetMonthlyCredits: number;
  monthStartsAt: Date;
  monthEndsAt: Date;
  now: Date;
};

/**
 * Computes the extra credits added to the current credit month on an annual upgrade:
 * `Math.ceil((targetMonthlyCredits - currentMonthlyCredits) * (remainingMs / totalMonthMs))`.
 */
export function proratedCreditDelta({
  currentMonthlyCredits,
  targetMonthlyCredits,
  monthStartsAt,
  monthEndsAt,
  now,
}: ProratedCreditDeltaInput): number {
  const extra = targetMonthlyCredits - currentMonthlyCredits;
  const totalMonthMs = monthEndsAt.getTime() - monthStartsAt.getTime();
  if (extra <= 0 || totalMonthMs <= 0) return 0;
  const remainingMs = Math.min(totalMonthMs, Math.max(0, monthEndsAt.getTime() - now.getTime()));
  return remainingMs === 0 ? 0 : Math.ceil(extra * (remainingMs / totalMonthMs));
}

export type CurrentTermWindow = {
  startsAt: Date;
  endsAt: Date;
  intervalMonths: number;
  monthlyCredits: number;
};

const termRowSchema = z.object({
  starts_at: z.date(),
  ends_at: z.date(),
  interval_months: bigintSchema,
  monthly_credits: bigintSchema,
});
const grantedAmountSchema = z.object({ amount: bigintSchema });

function mapTermRow(row: unknown): CurrentTermWindow | undefined {
  if (row === undefined) return undefined;
  const parsed = termRowSchema.parse(row);
  return {
    startsAt: parsed.starts_at,
    endsAt: parsed.ends_at,
    intervalMonths: parsed.interval_months,
    monthlyCredits: parsed.monthly_credits,
  };
}

export async function readTermWindows(
  tx: TenantTransaction,
  subscriptionId: string,
  at: Date,
): Promise<{ activeTerm: CurrentTermWindow | undefined; latestTerm: CurrentTermWindow | undefined }> {
  const termCols = "starts_at, ends_at, interval_months, monthly_credits";
  const [activeRow] = await tx.execute(
    `SELECT ${termCols} FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
        AND starts_at <= $2 AND ends_at > $2
      ORDER BY ends_at DESC LIMIT 1`,
    [subscriptionId, at],
  );
  const [latestRow] = await tx.execute(
    `SELECT ${termCols} FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
      ORDER BY ends_at DESC LIMIT 1`,
    [subscriptionId],
  );
  return { activeTerm: mapTermRow(activeRow), latestTerm: mapTermRow(latestRow) };
}

function cycleAnchorFor(activeTerm: CurrentTermWindow, periodEnd: Date): Date {
  const derived = addUtcMonths(periodEnd, -activeTerm.intervalMonths);
  if (derived.getTime() <= activeTerm.startsAt.getTime() && activeTerm.startsAt.getTime() < periodEnd.getTime()) {
    return derived;
  }
  return activeTerm.startsAt;
}

export function currentCreditMonthBounds(activeTerm: CurrentTermWindow, periodEnd: Date, at: Date) {
  const anchor = cycleAnchorFor(activeTerm, periodEnd);
  const index = creditMonthIndex(anchor, activeTerm.intervalMonths, at) ?? 0;
  return { monthStartsAt: addUtcMonths(anchor, index), monthEndsAt: creditMonthEnd(anchor, index, periodEnd) };
}

export async function readGrantedUpgradeCredits(tx: TenantTransaction, orderId: string): Promise<number> {
  const [row] = await tx.execute(
    `SELECT g.amount FROM app.credit_grants AS g
      JOIN app.payments AS p ON p.tenant_id = g.tenant_id AND p.dodo_payment_id = g.dodo_payment_id
      WHERE g.tenant_id = app.current_tenant_id() AND p.order_id = $1 AND g.source_kind = 'upgrade'
      LIMIT 1`,
    [orderId],
  );
  return row === undefined ? 0 : grantedAmountSchema.parse(row).amount;
}

export function resolveNextTermStart(input: {
  latestStartsAt: Date;
  orderCreatedAt: Date;
  monthEndsAt: Date;
  originalPeriodEnd: Date;
}): Date {
  if (
    input.latestStartsAt.getTime() <= input.orderCreatedAt.getTime() &&
    input.monthEndsAt.getTime() < input.originalPeriodEnd.getTime()
  ) {
    return input.monthEndsAt;
  }
  if (input.orderCreatedAt.getTime() <= input.latestStartsAt.getTime()) {
    return new Date(input.latestStartsAt.getTime() + 1);
  }
  return input.orderCreatedAt;
}
