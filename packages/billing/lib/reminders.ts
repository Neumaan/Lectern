import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { addUtcMonths, creditMonthIndex, creditMonthKey, dayMs } from "./access.ts";
import { openWallet } from "./ledger.ts";
import { bigintSchema } from "./pricing.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import { readWallet } from "./wallet.ts";

/** The credit-reminder notices accepted by `@acme/email`'s `queue`. */
export type ReminderNotice =
  | { key: string; notice: "lowCredits"; values: { credits: number } }
  | { key: string; notice: "packExpiring"; values: { credits: number; expiryDate: string } };

/** Queues one notice inside the caller's tenant transaction. Returns true only when newly inserted. */
export type QueueReminderNotice = (tx: TenantTransaction, message: ReminderNotice) => Promise<boolean>;

export type LowCreditNoticeOptions = {
  enabled: boolean;
  thresholdPercent: number;
  graceDays: number;
  now: Date;
  queue: QueueReminderNotice;
};

export type PackExpiryReminderOptions = {
  enabled: boolean;
  reminderDays: readonly number[];
  now: Date;
  queue: QueueReminderNotice;
};

const currentTermSchema = z.object({
  starts_at: z.date(),
  interval_months: bigintSchema,
});

const packGrantSchema = z.object({
  id: z.string(),
  remaining: bigintSchema,
  expires_at: z.date(),
});

const currentTermSql = `
  SELECT t.starts_at, t.interval_months
    FROM app.subscription_terms AS t
    WHERE t.tenant_id = app.current_tenant_id()
      AND t.subscription_id = $1
      AND t.starts_at <= $2::timestamptz
    ORDER BY (t.ends_at > $2::timestamptz) DESC,
      EXISTS (
        SELECT 1 FROM app.payments AS tp
        WHERE tp.tenant_id = t.tenant_id AND tp.dodo_payment_id = t.dodo_payment_id
          AND (COALESCE(tp.refund_status, '') = 'full'
            OR COALESCE(tp.dispute_status, '') IN ('dispute_lost', 'dispute_accepted', 'dispute_expired', 'dispute_cancelled'))
      ) ASC,
      t.ends_at DESC
    LIMIT 1`;

const expiringPacksSql = `
  SELECT id, remaining, expires_at
    FROM app.credit_grants
    WHERE tenant_id = app.current_tenant_id()
      AND source_kind = 'pack'
      AND remaining > 0
      AND frozen_at IS NULL
      AND reversed_at IS NULL
      AND starts_at <= $1::timestamptz
      AND expires_at > $1::timestamptz
    ORDER BY expires_at, created_at, id`;

async function readCreditMonthKey(
  tx: TenantTransaction,
  subscriptionId: string,
  now: Date,
): Promise<string | undefined> {
  const [row] = await tx.execute(currentTermSql, [subscriptionId, now]);
  if (row === undefined) return undefined;
  const term = currentTermSchema.parse(row);
  const index = creditMonthIndex(term.starts_at, term.interval_months, now) ?? term.interval_months - 1;
  if (index < 0) return undefined;
  return creditMonthKey(addUtcMonths(term.starts_at, index));
}

/**
 * Picks only the single most urgent reminder window crossed so a missed daily run never queues a backlog.
 * For `[14, 3]` with 2 days remaining, returns `3` (not both `14` and `3`).
 */
function pickReminderDay(sortedAscDays: readonly number[], daysRemaining: number): number | undefined {
  return sortedAscDays.find((day) => day >= daysRemaining);
}

/**
 * Queues at most one `lowCredits` notice per credit month when the account has paid access and its available
 * balance (packs included) is at or below `thresholdPercent` of the plan's monthly credits.
 */
export async function maybeQueueLowCreditNotice(
  tx: TenantTransaction,
  options: LowCreditNoticeOptions,
): Promise<boolean> {
  if (!options.enabled) return false;
  const wallet = await readWallet(tx, options.now);
  const state = await readSubscriptionState(tx, { graceDays: options.graceDays, now: options.now });
  if (!state.paidAccess || state.subscriptionId === undefined || state.monthlyCredits === undefined) {
    return false;
  }
  const threshold = Math.floor((state.monthlyCredits * options.thresholdPercent) / 100);
  if (wallet.available > threshold) return false;
  const monthKey = await readCreditMonthKey(tx, state.subscriptionId, options.now);
  if (monthKey === undefined) return false;
  return options.queue(tx, {
    key: `low-credits:${state.subscriptionId}:${monthKey}`,
    notice: "lowCredits",
    values: { credits: wallet.available },
  });
}

/**
 * Queues `packExpiring` notices for unexpired, unfrozen pack grants with remaining credits.
 * Each grant gets at most one reminder per configured day window; if multiple windows were crossed before
 * this run, only the most urgent window is queued.
 */
export async function queuePackExpiryReminders(
  tx: TenantTransaction,
  options: PackExpiryReminderOptions,
): Promise<number> {
  if (!options.enabled) return 0;
  const sortedAscDays = [...new Set(options.reminderDays)]
    .filter((day) => Number.isInteger(day) && day > 0)
    .toSorted((a, b) => a - b);
  if (sortedAscDays.length === 0) return 0;
  await openWallet(tx, options.now);
  const rows = await tx.execute(expiringPacksSql, [options.now]);
  let queued = 0;
  for (const row of rows) {
    const grant = packGrantSchema.parse(row);
    const daysRemaining = Math.ceil((grant.expires_at.getTime() - options.now.getTime()) / dayMs);
    const chosenDay = pickReminderDay(sortedAscDays, daysRemaining);
    if (chosenDay === undefined) continue;
    const inserted = await options.queue(tx, {
      key: `pack-expiring:${grant.id}:${chosenDay}`,
      notice: "packExpiring",
      values: { credits: grant.remaining, expiryDate: grant.expires_at.toISOString().slice(0, 10) },
    });
    if (inserted) queued += 1;
  }
  return queued;
}
