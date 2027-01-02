import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import {
  addUtcMonths,
  creditMonthEnd,
  creditMonthIndex,
  creditMonthKey,
  terminalLostDisputeStatuses,
} from "./access.ts";
import { bigintSchema } from "./pricing.ts";

const annualTermSchema = z.object({
  subscription_id: z.string(),
  dodo_payment_id: z.string(),
  interval_months: bigintSchema,
  monthly_credits: bigintSchema,
  starts_at: z.date(),
  ends_at: z.date(),
  cycle_end: z.date(),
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
      (SELECT MAX(t2.ends_at) FROM app.subscription_terms AS t2
        WHERE t2.tenant_id = term.tenant_id AND t2.subscription_id = term.subscription_id
          AND t2.ends_at >= term.ends_at
          AND t2.interval_months = term.interval_months
          AND t2.ends_at <= (term.starts_at + make_interval(months => term.interval_months::int))
      ) AS cycle_end,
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
      AND NOT (COALESCE(pay.dispute_status, '') = ANY($2::text[]))
      AND NOT EXISTS (
        SELECT 1 FROM app.credit_grants AS g
        WHERE g.tenant_id = term.tenant_id AND g.dodo_payment_id = term.dodo_payment_id
          AND g.reversed_at IS NOT NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM app.credit_grants AS g
        WHERE g.tenant_id = term.tenant_id AND g.dodo_payment_id = term.dodo_payment_id
          AND g.source_kind = 'upgrade'
          AND g.starts_at <= $1 AND g.expires_at > $1
      )`;

/** Grants the current credit month for active multi-month terms without creating missed past months. */
export async function grantDueAnnualMonths(
  tx: TenantTransaction,
  now: Date,
  apply: (grant: AnnualGrant) => Promise<void>,
): Promise<void> {
  for (const row of await tx.execute(activeAnnualTermsSql, [now, [...terminalLostDisputeStatuses]])) {
    const term = annualTermSchema.parse(row);
    const derivedAnchor = addUtcMonths(term.cycle_end, -term.interval_months);
    const cycleAnchor =
      derivedAnchor.getTime() <= term.starts_at.getTime() && term.starts_at.getTime() < term.cycle_end.getTime()
        ? derivedAnchor
        : term.starts_at;
    const index = creditMonthIndex(cycleAnchor, term.interval_months, now);
    if (index === undefined) continue;
    const startsAt = addUtcMonths(cycleAnchor, index);
    const expiresAt = creditMonthEnd(cycleAnchor, index, term.ends_at);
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
