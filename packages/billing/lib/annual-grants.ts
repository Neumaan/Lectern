import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { addUtcMonths, creditMonthEnd, creditMonthIndex, creditMonthKey } from "./access.ts";
import { bigintSchema } from "./pricing.ts";

const annualTermSchema = z.object({
  subscription_id: z.string(),
  dodo_payment_id: z.string(),
  interval_months: bigintSchema,
  monthly_credits: bigintSchema,
  starts_at: z.date(),
  ends_at: z.date(),
  frozen: z.boolean(),
});

export type AnnualGrant = {
  source: "plan";
  key: string;
  credits: number;
  startsAt: Date;
  expiresAt: Date;
  paymentId: string;
  frozen: boolean;
};

const activeAnnualTermsSql = `
  SELECT term.subscription_id, term.dodo_payment_id, term.interval_months, term.monthly_credits,
      term.starts_at, term.ends_at,
      EXISTS (
        SELECT 1 FROM app.credit_grants AS g
        WHERE g.tenant_id = term.tenant_id AND g.dodo_payment_id = term.dodo_payment_id
          AND g.frozen_at IS NOT NULL
      ) AS frozen
    FROM app.subscription_terms AS term
    JOIN app.subscriptions AS sub ON sub.tenant_id = term.tenant_id AND sub.id = term.subscription_id
    JOIN app.payments AS pay ON pay.tenant_id = term.tenant_id AND pay.dodo_payment_id = term.dodo_payment_id
    WHERE term.tenant_id = app.current_tenant_id()
      AND term.interval_months > 1 AND term.starts_at <= $1 AND term.ends_at > $1
      AND sub.ended_at IS NULL AND pay.status = 'succeeded'
      AND COALESCE(pay.refund_status, '') <> 'full'
      AND COALESCE(pay.dispute_status, '') NOT IN ('dispute_lost', 'dispute_accepted', 'dispute_expired')
      AND NOT EXISTS (
        SELECT 1 FROM app.credit_grants AS g
        WHERE g.tenant_id = term.tenant_id AND g.dodo_payment_id = term.dodo_payment_id
          AND g.reversed_at IS NOT NULL
      )`;

/** Grants the current credit month for active multi-month terms without creating missed past months. */
export async function grantDueAnnualMonths(
  tx: TenantTransaction,
  now: Date,
  apply: (grant: AnnualGrant) => Promise<void>,
): Promise<void> {
  for (const row of await tx.execute(activeAnnualTermsSql, [now])) {
    const term = annualTermSchema.parse(row);
    const index = creditMonthIndex(term.starts_at, term.interval_months, now);
    if (index === undefined) continue;
    const startsAt = addUtcMonths(term.starts_at, index);
    const expiresAt = creditMonthEnd(term.starts_at, index, term.ends_at);
    if (expiresAt <= now) continue;
    await apply({
      source: "plan",
      key: `${term.subscription_id}:${creditMonthKey(startsAt)}`,
      credits: term.monthly_credits,
      startsAt,
      expiresAt,
      paymentId: term.dodo_payment_id,
      frozen: term.frozen,
    });
  }
}
