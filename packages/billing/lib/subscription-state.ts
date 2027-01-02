import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import {
  addUtcMonths,
  evaluateSubscriptionState,
  terminalLostDisputeStatuses,
  type EvaluatedSubscriptionState,
} from "./access.ts";
import { lockAccount } from "./accounts.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { cancelDodoSubscription, setDodoCancelAtPeriodEnd } from "./dodo-records.ts";
import { bigintSchema } from "./pricing.ts";

const subFactSchema = z.object({
  id: z.string(),
  dodo_subscription_id: z.string(),
  dodo_status: z.string(),
  cancel_at_period_end: z.boolean(),
  ended_at: z.date().nullable(),
  plan_key: z.string(),
  interval_months: bigintSchema,
  monthly_credits: bigintSchema,
  period_start: z.date(),
  period_end: z.date(),
  truncated_by_reversed: z.boolean(),
  refund_status: z.string().nullable(),
  dispute_status: z.string().nullable(),
  last_failed_renewal_at: z.date().nullable(),
});

export type AccountSubscriptionState = EvaluatedSubscriptionState & {
  subscriptionId?: string;
  dodoSubscriptionId?: string;
  planKey?: string;
  intervalMonths?: number;
  monthlyCredits?: number;
  endedAt?: Date | null;
};

const subscriptionFactSql = `
  SELECT sub.id, sub.dodo_subscription_id, sub.dodo_status, sub.cancel_at_period_end, sub.ended_at,
      term.plan_key, term.interval_months, term.monthly_credits,
      term.starts_at AS period_start, term.ends_at AS period_end,
      EXISTS (
        SELECT 1 FROM app.subscription_terms AS later
        JOIN app.payments AS lp
          ON lp.tenant_id = later.tenant_id AND lp.dodo_payment_id = later.dodo_payment_id
        WHERE later.tenant_id = term.tenant_id
          AND later.subscription_id = term.subscription_id
          AND later.starts_at >= term.ends_at
          AND (COALESCE(lp.refund_status, '') = 'full'
            OR COALESCE(lp.dispute_status, '') = ANY($1::text[]))
      ) AS truncated_by_reversed,
      pay.refund_status, pay.dispute_status,
      (
        SELECT max(rp.charged_at) FROM app.payments AS rp
        WHERE rp.tenant_id = sub.tenant_id
          AND rp.dodo_subscription_id = sub.dodo_subscription_id
          AND rp.status = 'failed'
      ) AS last_failed_renewal_at
    FROM app.subscriptions AS sub
    JOIN LATERAL (
      SELECT * FROM app.subscription_terms AS t
      WHERE t.tenant_id = sub.tenant_id AND t.subscription_id = sub.id
      ORDER BY EXISTS (
        SELECT 1 FROM app.payments AS tp
        WHERE tp.tenant_id = t.tenant_id AND tp.dodo_payment_id = t.dodo_payment_id
          AND (COALESCE(tp.refund_status, '') = 'full'
            OR COALESCE(tp.dispute_status, '') = ANY($1::text[]))
      ) ASC, t.ends_at DESC LIMIT 1
    ) AS term ON true
    JOIN app.payments AS pay
      ON pay.tenant_id = term.tenant_id AND pay.dodo_payment_id = term.dodo_payment_id
    WHERE sub.tenant_id = app.current_tenant_id()
    ORDER BY (sub.ended_at IS NULL) DESC, term.ends_at DESC
    LIMIT 1`;

/** Reads the account's current subscription state and paid-access decision inside a tenant transaction. */
export async function readSubscriptionState(
  tx: TenantTransaction,
  options: { graceDays: number; now: Date },
): Promise<AccountSubscriptionState> {
  const [row] = await tx.execute(subscriptionFactSql, [[...terminalLostDisputeStatuses]]);
  if (row === undefined) return evaluateSubscriptionState(undefined, options);
  const fact = subFactSchema.parse(row);
  const originalEnd = addUtcMonths(fact.period_start, fact.interval_months);
  const periodEnd =
    fact.truncated_by_reversed && originalEnd.getTime() > fact.period_end.getTime()
      ? originalEnd
      : fact.period_end;
  const renewalFailed =
    fact.last_failed_renewal_at !== null && fact.last_failed_renewal_at.getTime() >= periodEnd.getTime();
  const reversed =
    fact.refund_status === "full" ||
    (fact.dispute_status !== null && terminalLostDisputeStatuses.has(fact.dispute_status));
  const evaluated = evaluateSubscriptionState(
    {
      dodoStatus: fact.dodo_status,
      cancelAtPeriodEnd: fact.cancel_at_period_end,
      periodEnd,
      endedAt: fact.ended_at,
      latestPaymentReversed: reversed,
      latestRenewalFailed: renewalFailed,
    },
    options,
  );
  return {
    ...evaluated,
    subscriptionId: fact.id,
    dodoSubscriptionId: fact.dodo_subscription_id,
    planKey: fact.plan_key,
    intervalMonths: fact.interval_months,
    monthlyCredits: fact.monthly_credits,
    endedAt: fact.ended_at,
  };
}

export type GraceEndOptions = {
  database: Pick<Database, "withTenant">;
  dodo: DodoSettings;
  deadlineMs: number;
  now: () => Date;
};

/** Cancels a live subscription in Dodo once its grace window has ended, then marks it ended locally. */
export async function endExpiredGrace(
  options: GraceEndOptions,
  tenantId: TenantId,
  graceDays: number,
): Promise<{ ended: boolean }> {
  const state = await options.database.withTenant(tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays, now: options.now() }),
  );
  if (
    state.state !== "ended" ||
    state.endedAt !== null ||
    state.subscriptionId === undefined ||
    state.dodoSubscriptionId === undefined
  ) {
    return { ended: false };
  }
  const key = `end-grace-${state.subscriptionId}`;
  const confirmed = await cancelDodoSubscription(
    options.dodo,
    state.dodoSubscriptionId,
    key,
    AbortSignal.timeout(options.deadlineMs),
  );
  if (!confirmed) return { ended: false };
  const now = options.now();
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const current = await readSubscriptionState(tx, { graceDays, now });
    if (current.state !== "ended" || current.endedAt !== null || current.subscriptionId !== state.subscriptionId) {
      return { ended: false };
    }
    await tx.execute(
      `UPDATE app.subscriptions SET dodo_status = 'cancelled', ended_at = COALESCE(ended_at, $2)
        WHERE tenant_id = app.current_tenant_id() AND id = $1`,
      [state.subscriptionId, now],
    );
    return { ended: true };
  });
}

export type CancellationResult =
  | { status: "ok"; state: "active" | "ending"; periodEnd: string }
  | { status: "refused"; reason: "not_available" | "period_ended" };

export type CancellationOptions = GraceEndOptions & { graceDays: number };

function checkCancellable(
  state: AccountSubscriptionState,
  targetState: "active" | "ending",
): CancellationResult | { subscriptionId: string; dodoSubscriptionId: string } {
  if (state.state === "ended") return { status: "refused", reason: "period_ended" };
  const live = state.state === "active" || state.state === "ending";
  if (!live || !state.subscriptionId || !state.dodoSubscriptionId || !state.periodEnd) {
    return { status: "refused", reason: "not_available" };
  }
  if (state.state === targetState) {
    return { status: "ok", state: targetState, periodEnd: state.periodEnd.toISOString() };
  }
  return { subscriptionId: state.subscriptionId, dodoSubscriptionId: state.dodoSubscriptionId };
}

async function applyCancellationLocal(
  options: CancellationOptions,
  tenantId: TenantId,
  update: { subscriptionId: string; cancelAtPeriodEnd: boolean; targetState: "active" | "ending" },
): Promise<CancellationResult> {
  const updatedAt = options.now();
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const current = await readSubscriptionState(tx, { graceDays: options.graceDays, now: updatedAt });
    if (
      current.state === "ended" ||
      current.subscriptionId !== update.subscriptionId ||
      current.periodEnd === undefined
    ) {
      return { status: "refused", reason: "period_ended" };
    }
    await tx.execute(
      `UPDATE app.subscriptions SET cancel_at_period_end = $2
        WHERE tenant_id = app.current_tenant_id() AND id = $1`,
      [update.subscriptionId, update.cancelAtPeriodEnd],
    );
    return { status: "ok", state: update.targetState, periodEnd: current.periodEnd.toISOString() };
  });
}

/** Stops renewal at period end or undoes a scheduled cancellation inside the paid period. */
export async function setSubscriptionCancellation(
  options: CancellationOptions,
  tenantId: TenantId,
  input: { cancelAtPeriodEnd: boolean; requestKey: string },
): Promise<CancellationResult> {
  const { cancelAtPeriodEnd, requestKey } = input;
  const targetState = cancelAtPeriodEnd ? "ending" : "active";
  const state = await options.database.withTenant(tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: options.graceDays, now: options.now() }),
  );
  const ready = checkCancellable(state, targetState);
  if ("status" in ready) return ready;
  const idempotencyKey = `sub-${cancelAtPeriodEnd ? "cancel" : "undo"}-${ready.subscriptionId}-${requestKey}`;
  const confirmed = await setDodoCancelAtPeriodEnd(
    options.dodo,
    { subscriptionId: ready.dodoSubscriptionId, cancelAtPeriodEnd, idempotencyKey },
    AbortSignal.timeout(options.deadlineMs),
  );
  if (!confirmed) return { status: "refused", reason: "not_available" };
  return applyCancellationLocal(options, tenantId, {
    subscriptionId: ready.subscriptionId,
    cancelAtPeriodEnd,
    targetState,
  });
}
