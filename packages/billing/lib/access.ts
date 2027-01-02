/** Adds whole UTC months to an anchor date, clamping the day to the last day of shorter months. */
export function addUtcMonths(anchor: Date, months: number): Date {
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth() + months;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = ((month % 12) + 12) % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const day = Math.min(anchor.getUTCDate(), daysInMonth);
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/** The `YYYY-MM-DD` UTC calendar date used in plan credit-grant source keys. */
export function creditMonthKey(monthStart: Date): string {
  return monthStart.toISOString().slice(0, 10);
}

/** End of the credit month starting at `monthStart`, never extending past the paid period end. */
export function creditMonthEnd(anchor: Date, monthIndex: number, periodEnd: Date): Date {
  const next = addUtcMonths(anchor, monthIndex + 1);
  return next.getTime() < periodEnd.getTime() ? next : periodEnd;
}

/** Zero-based index of the credit month containing `now`, or undefined when outside the term. */
export function creditMonthIndex(anchor: Date, intervalMonths: number, now: Date): number | undefined {
  const target = now.getTime();
  if (target < anchor.getTime()) return undefined;
  for (let index = 0; index < intervalMonths; index += 1) {
    if (target < addUtcMonths(anchor, index + 1).getTime()) return index;
  }
  return undefined;
}

export const dayMs = 86_400_000;
const failedDodoStatuses = new Set(["on_hold", "past_due", "failed"]);
export const lostDisputeStatuses = new Set(["dispute_lost", "dispute_accepted", "dispute_expired"]);
/** Superset including `dispute_cancelled`, pending Ticket 01 confirmation in Dodo test mode. */
export const terminalLostDisputeStatuses = new Set([...lostDisputeStatuses, "dispute_cancelled"]);

export type SubscriptionFacts = {
  dodoStatus: string;
  cancelAtPeriodEnd: boolean;
  periodEnd: Date;
  endedAt: Date | null;
  latestPaymentReversed: boolean;
  latestRenewalFailed: boolean;
};

export type EvaluatedSubscriptionState = {
  state: "none" | "active" | "ending" | "grace" | "ended";
  paidAccess: boolean;
  entitlement: "active" | "expired";
  renewalStatus: "ok" | "confirming" | "failed" | "cancelled";
  periodEnd?: Date;
  graceEndsAt?: Date;
};

function evaluatePastPeriod(
  facts: SubscriptionFacts,
  options: { graceDays: number; now: Date },
  cancelled: boolean,
): EvaluatedSubscriptionState {
  const { periodEnd } = facts;
  if (cancelled) {
    return { state: "ended", paidAccess: false, entitlement: "expired", renewalStatus: "cancelled", periodEnd };
  }
  const graceEndsAt = new Date(periodEnd.getTime() + options.graceDays * dayMs);
  const failed = facts.latestRenewalFailed || failedDodoStatuses.has(facts.dodoStatus);
  if (options.now.getTime() < graceEndsAt.getTime()) {
    const renewalStatus = failed ? "failed" : "confirming";
    return { state: "grace", paidAccess: true, entitlement: "active", renewalStatus, periodEnd, graceEndsAt };
  }
  return {
    state: "ended",
    paidAccess: false,
    entitlement: "expired",
    renewalStatus: "failed",
    periodEnd,
    graceEndsAt,
  };
}

/** Computes paid access from stored subscription facts, the grace setting and a clock. */
export function evaluateSubscriptionState(
  facts: SubscriptionFacts | undefined,
  options: { graceDays: number; now: Date },
): EvaluatedSubscriptionState {
  if (facts === undefined) {
    return { state: "none", paidAccess: false, entitlement: "expired", renewalStatus: "ok" };
  }
  const { periodEnd } = facts;
  const cancelled = facts.cancelAtPeriodEnd || facts.dodoStatus === "cancelled";
  if (facts.endedAt !== null || facts.latestPaymentReversed) {
    const renewalStatus = cancelled || facts.latestPaymentReversed ? "cancelled" : "failed";
    return { state: "ended", paidAccess: false, entitlement: "expired", renewalStatus, periodEnd };
  }
  if (options.now.getTime() < periodEnd.getTime()) {
    return {
      state: cancelled ? "ending" : "active",
      paidAccess: true,
      entitlement: "active",
      renewalStatus: cancelled ? "cancelled" : "ok",
      periodEnd,
    };
  }
  return evaluatePastPeriod(facts, options, cancelled);
}
