import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { addUtcMonths, lostDisputeStatuses } from "./access.ts";
import { lockAccount } from "./accounts.ts";
import { reversePayment, setPaymentFrozen } from "./ledger.ts";
import { bigintSchema } from "./pricing.ts";

export type DisputeState = "open" | "won" | "lost" | "none";
export type RefundState = "full" | "partial" | "none";

export type PaymentDisputeInput = { dispute_status: string };
export type PaymentRefundInput = { status: string; is_partial?: boolean | undefined };

export type PartialRefundMismatch = {
  kind: "partial_refund";
  reference: string;
};

export type ReversalOptions = {
  now: Date;
};

export type ReversalInput = {
  paymentId: string;
  orderKind: "plan" | "pack" | "upgrade";
  dodoSubscriptionId?: string | undefined;
  refunds: readonly PaymentRefundInput[];
  disputes: readonly PaymentDisputeInput[];
};

export type ReversalResult = {
  action: "none" | "frozen" | "unfrozen" | "reversed" | "partial_refund";
  disputeState: DisputeState;
  refundState: RefundState;
  hasEarlierValidTerm: boolean;
  stopRenewalInDodo: boolean;
  dodoSubscriptionId?: string;
  mismatch?: PartialRefundMismatch;
};

const openDisputeStatuses = new Set(["dispute_opened", "dispute_challenged"]);
const wonDisputeStatuses = new Set(["dispute_won"]);
/**
 * Includes `dispute_cancelled` alongside `access.ts` lost dispute statuses.
 * Confirm `dispute.cancelled` and `dispute.expired` money semantics against Dodo test mode in Ticket 01.
 */
export const terminalLostDisputeStatuses = new Set([...lostDisputeStatuses, "dispute_cancelled"]);

const reversedFlagSchema = z.object({ reversed: z.boolean() });
const subscriptionIdSchema = z.object({ dodo_subscription_id: z.string().nullable() });
const earlierTermSchema = z.object({
  starts_at: z.date(),
  ends_at: z.date(),
  interval_months: bigintSchema,
  truncated_by_reversed: z.boolean(),
});

/**
 * Classifies a payment's dispute records into one state.
 * Precedence is `lost > open > won > none` so a terminal loss always wins and an open second dispute still freezes.
 * Note: `dispute_cancelled` is treated as lost pending Ticket 01 confirmation in Dodo test mode.
 */
export function classifyDisputeState(disputes: readonly PaymentDisputeInput[]): DisputeState {
  if (disputes.some((entry) => terminalLostDisputeStatuses.has(entry.dispute_status))) return "lost";
  if (disputes.some((entry) => openDisputeStatuses.has(entry.dispute_status))) return "open";
  if (disputes.some((entry) => wonDisputeStatuses.has(entry.dispute_status))) return "won";
  return "none";
}

/**
 * Classifies a payment's refund records into `"full" | "partial" | "none"`.
 * Only succeeded refunds count; pending and failed refunds return `"none"`.
 */
export function classifyRefundState(refunds: readonly PaymentRefundInput[]): RefundState {
  const succeeded = refunds.filter((entry) => entry.status === "succeeded");
  if (succeeded.length === 0) return "none";
  return succeeded.some((entry) => entry.is_partial !== true) ? "full" : "partial";
}

const earlierValidTermsSql = `
  SELECT term.starts_at, term.ends_at, term.interval_months,
      EXISTS (
        SELECT 1
          FROM app.subscription_terms AS later
          LEFT JOIN app.payments AS later_pay
            ON later_pay.tenant_id = later.tenant_id AND later_pay.dodo_payment_id = later.dodo_payment_id
          WHERE later.tenant_id = term.tenant_id
            AND later.subscription_id = term.subscription_id
            AND later.starts_at >= term.ends_at
            AND (
              later.dodo_payment_id = $1
              OR COALESCE(later_pay.refund_status, '') = 'full'
              OR COALESCE(later_pay.dispute_status, '') = ANY($3::text[])
              OR EXISTS (
                SELECT 1 FROM app.credit_grants AS lg
                WHERE lg.tenant_id = later.tenant_id
                  AND lg.dodo_payment_id = later.dodo_payment_id
                  AND lg.reversed_at IS NOT NULL
              )
            )
      ) AS truncated_by_reversed
    FROM app.subscription_terms AS term
    JOIN app.payments AS pay
      ON pay.tenant_id = term.tenant_id AND pay.dodo_payment_id = term.dodo_payment_id
    WHERE term.tenant_id = app.current_tenant_id()
      AND term.dodo_payment_id <> $1
      AND term.starts_at <= $2
      AND pay.status = 'succeeded'
      AND COALESCE(pay.refund_status, '') <> 'full'
      AND NOT (COALESCE(pay.dispute_status, '') = ANY($3::text[]))
      AND NOT EXISTS (
        SELECT 1 FROM app.credit_grants AS grant_row
        WHERE grant_row.tenant_id = term.tenant_id
          AND grant_row.dodo_payment_id = term.dodo_payment_id
          AND grant_row.reversed_at IS NOT NULL
      )`;

function termCoversTime(row: unknown, nowMs: number): boolean {
  const term = earlierTermSchema.parse(row);
  if (term.ends_at.getTime() > nowMs) return true;
  if (!term.truncated_by_reversed) return false;
  return addUtcMonths(term.starts_at, term.interval_months).getTime() > nowMs;
}

/**
 * Returns true when another succeeded, non-reversed subscription term covers `now`.
 * When an earlier term was truncated by a reversed upgrade term, uses the earlier term's original paid window
 * (`addUtcMonths(starts_at, interval_months)`) without mutating historical term rows.
 * Used after reversing a plan or upgrade payment to decide whether earlier paid access continues.
 */
export async function hasEarlierValidTerm(
  tx: TenantTransaction,
  reversedPaymentId: string,
  now: Date,
): Promise<boolean> {
  const rows = await tx.execute(earlierValidTermsSql, [reversedPaymentId, now, [...terminalLostDisputeStatuses]]);
  const nowMs = now.getTime();
  return rows.some((row) => termCoversTime(row, nowMs));
}

async function isPaymentReversed(tx: TenantTransaction, paymentId: string): Promise<boolean> {
  const [row] = await tx.execute(
    `SELECT (
        EXISTS (
          SELECT 1 FROM app.credit_grants
          WHERE tenant_id = app.current_tenant_id()
            AND dodo_payment_id = $1
            AND reversed_at IS NOT NULL
        )
        OR EXISTS (
          SELECT 1 FROM app.payments
          WHERE tenant_id = app.current_tenant_id()
            AND dodo_payment_id = $1
            AND (
              refund_status = 'full'
              OR COALESCE(dispute_status, '') = ANY($2::text[])
            )
        )
      ) AS reversed`,
    [paymentId, [...terminalLostDisputeStatuses]],
  );
  return reversedFlagSchema.parse(row).reversed;
}

async function resolveDodoSubscriptionId(
  tx: TenantTransaction,
  paymentId: string,
  hint: string | undefined,
): Promise<string | undefined> {
  if (hint !== undefined) return hint;
  const [row] = await tx.execute(
    `SELECT COALESCE(
        (SELECT dodo_subscription_id FROM app.payments
          WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1),
        (SELECT sub.dodo_subscription_id
          FROM app.subscription_terms AS term
          JOIN app.subscriptions AS sub
            ON sub.tenant_id = term.tenant_id AND sub.id = term.subscription_id
          WHERE term.tenant_id = app.current_tenant_id() AND term.dodo_payment_id = $1
          LIMIT 1)
      ) AS dodo_subscription_id`,
    [paymentId],
  );
  return subscriptionIdSchema.parse(row).dodo_subscription_id ?? undefined;
}

function buildReversalResult(
  action: ReversalResult["action"],
  disputeState: DisputeState,
  refundState: RefundState,
  mismatch: PartialRefundMismatch | undefined,
): ReversalResult {
  return {
    action,
    disputeState,
    refundState,
    hasEarlierValidTerm: false,
    stopRenewalInDodo: false,
    ...(mismatch !== undefined ? { mismatch } : {}),
  };
}

async function applyReversedOutcome(
  tx: TenantTransaction,
  options: ReversalOptions,
  input: ReversalInput,
  state: { disputeState: DisputeState; refundState: RefundState; mismatch: PartialRefundMismatch | undefined },
): Promise<ReversalResult> {
  await reversePayment(tx, input.paymentId, options.now);
  const isSubscriptionPayment = input.orderKind === "plan" || input.orderKind === "upgrade";
  const earlierValid = isSubscriptionPayment ? await hasEarlierValidTerm(tx, input.paymentId, options.now) : false;
  const dodoSubscriptionId = isSubscriptionPayment
    ? await resolveDodoSubscriptionId(tx, input.paymentId, input.dodoSubscriptionId)
    : undefined;
  return {
    ...buildReversalResult("reversed", state.disputeState, state.refundState, state.mismatch),
    hasEarlierValidTerm: earlierValid,
    stopRenewalInDodo: isSubscriptionPayment && !earlierValid && dodoSubscriptionId !== undefined,
    ...(dodoSubscriptionId !== undefined ? { dodoSubscriptionId } : {}),
  };
}

/**
 * Applies dispute and refund effects for one synced payment under the account lock.
 * Callers must stop renewal in Dodo outside this transaction when `stopRenewalInDodo` is true,
 * and record `mismatch` in the Operations tenant when present.
 */
export async function applyPaymentReversal(
  tx: TenantTransaction,
  options: ReversalOptions,
  input: ReversalInput,
): Promise<ReversalResult> {
  await lockAccount(tx);
  const disputeState = classifyDisputeState(input.disputes);
  const refundState = classifyRefundState(input.refunds);
  const mismatch: PartialRefundMismatch | undefined =
    refundState === "partial" ? { kind: "partial_refund", reference: input.paymentId } : undefined;
  const shouldReverse =
    refundState === "full" || disputeState === "lost" || (await isPaymentReversed(tx, input.paymentId));
  if (shouldReverse) {
    return applyReversedOutcome(tx, options, input, { disputeState, refundState, mismatch });
  }
  if (disputeState === "open" || disputeState === "won") {
    const freeze = disputeState === "open";
    await setPaymentFrozen(tx, input.paymentId, freeze, options.now);
    return buildReversalResult(freeze ? "frozen" : "unfrozen", disputeState, refundState, mismatch);
  }
  const action = mismatch === undefined ? "none" : "partial_refund";
  return buildReversalResult(action, disputeState, refundState, mismatch);
}
