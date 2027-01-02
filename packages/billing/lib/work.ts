import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import type { createLogger } from "@acme/logger";
import {
  findHold,
  markStarted,
  placeHold,
  recordUsage,
  requireHold,
  restartDeadline,
  type Hold,
} from "./holds.ts";
import { availableIn, closeHold, openWallet, unspentBatches } from "./ledger.ts";
import {
  hasUsage,
  parseOutcome,
  priceOutcome,
  quoteSteps,
  type CreditRules,
  type Outcome,
  type Step,
} from "./pricing.ts";

export type WorkOptions = {
  database: Pick<Database, "withTenant">;
  logger: Pick<ReturnType<typeof createLogger>, "warn">;
  now: () => Date;
  /** The credit rules of the active published settings version. */
  rules: () => Promise<CreditRules>;
  /**
   * Whether the owner has paid access. It runs under the account lock and before the balance is read, so it can also
   * grant the credit month that is due.
   */
  paidAccess: (tx: TenantTransaction, now: Date) => Promise<boolean>;
  /** Runs inside the settle transaction after a positive charge closes a hold. Returns true if a notice was queued. */
  onCreditsCharged?: ((tx: TenantTransaction, now: Date) => Promise<boolean>) | undefined;
  /** Runs after commit when `onCreditsCharged` returned true. */
  deliverNotices?: ((tenantId: TenantId) => Promise<void>) | undefined;
};

export type Action = {
  /** Unique per action. Repeating it returns the first hold. */
  key: string;
  steps: readonly Step[];
  /** The quoted `amount` the owner approved. A hold never takes more. */
  approvedCredits: number;
};

export type HeldAction = Pick<Hold, "actionKey" | "status" | "estimate" | "amount" | "charge" | "deadline">;

export type HoldResult =
  | { status: "held"; hold: HeldAction }
  | {
      status: "refused";
      reason: "paid_access_required" | "approval_exceeded" | "insufficient_credits";
      available: number;
      needed: number;
    };

function toHeldAction({ actionKey, status, estimate, amount, charge, deadline }: Hold): HeldAction {
  return { actionKey, status, estimate, amount, charge, deadline };
}

const isClosed = (hold: Hold) => hold.status === "settled" || hold.status === "released";

type Price = { approved: number; needed: number };

async function refusal(tx: TenantTransaction, { approved, needed }: Price, options: WorkOptions, now: Date) {
  const hasAccess = await options.paidAccess(tx, now);
  const available = availableIn(await unspentBatches(tx), now);
  const refuse = (reason: Extract<HoldResult, { status: "refused" }>["reason"]) =>
    ({ status: "refused", reason, available, needed }) as const;
  if (!hasAccess) return refuse("paid_access_required");
  if (needed > approved) return refuse("approval_exceeded");
  return available < needed ? refuse("insufficient_credits") : undefined;
}

async function hold(options: WorkOptions, tenantId: TenantId, action: Action): Promise<HoldResult> {
  const rules = await options.rules();
  const quoted = quoteSteps(action.steps, rules);
  const price = { approved: action.approvedCredits, needed: quoted.amount };
  const now = options.now();
  return options.database.withTenant(tenantId, async (tx) => {
    await openWallet(tx, now);
    const first = await findHold(tx, action.key);
    if (first !== undefined) return { status: "held", hold: toHeldAction(first) };
    const refused = await refusal(tx, price, options, now);
    if (refused !== undefined) return refused;
    const terms = { actionKey: action.key, steps: action.steps, ...quoted };
    return { status: "held", hold: toHeldAction(await placeHold(tx, terms, rules, now)) };
  });
}

type SettleInput = {
  actionKey: string;
  outcome: Outcome;
  now: Date;
  onCreditsCharged?: WorkOptions["onCreditsCharged"];
};

async function settleInside(tx: TenantTransaction, { actionKey, outcome, now, onCreditsCharged }: SettleInput) {
  const { result, usage } = parseOutcome(outcome);
  await openWallet(tx, now);
  const reported = await recordUsage(tx, await requireHold(tx, actionKey), usage);
  if (isClosed(reported)) return { hold: reported, excess: 0, noticeQueued: false };
  if (result === "failed_unknown_cost" && !hasUsage(reported.steps)) {
    if (reported.status === "open") await restartDeadline(tx, reported, "unknown", now);
    return { hold: await requireHold(tx, actionKey), excess: 0, noticeQueued: false };
  }
  const price = priceOutcome(reported, result);
  await closeHold(tx, reported.id, { status: "settled", ...price }, now);
  const noticeQueued =
    price.charge > 0 && onCreditsCharged !== undefined ? await onCreditsCharged(tx, now) : false;
  return { hold: await requireHold(tx, actionKey), excess: price.excess, noticeQueued };
}

/** What AI features use to charge for an action: quote it, hold the approved credits, then settle the hold. */
export function createWork(options: WorkOptions) {
  const { database, logger, now } = options;
  return {
    /** The Estimate, and the `amount` to approve, which is the most the action can charge. */
    quote: async (steps: readonly Step[]) => quoteSteps(steps, await options.rules()),
    hold: (tenantId: TenantId, action: Action) => hold(options, tenantId, action),
    /** Call before the step's provider call. False means that the hold is no longer open, so do not make the call. */
    startStep: (tenantId: TenantId, actionKey: string, stepKey: string): Promise<boolean> =>
      database.withTenant(tenantId, async (tx) => {
        const at = now();
        await openWallet(tx, at);
        const found = await requireHold(tx, actionKey);
        if (found.status !== "open") return false;
        await markStarted(tx, found, stepKey, at);
        return true;
      }),
    /** Charges the action once and returns the rest. Repeating it returns the first result. */
    async settle(tenantId: TenantId, actionKey: string, outcome: Outcome): Promise<HeldAction> {
      const settled = await database.withTenant(tenantId, (tx) =>
        settleInside(tx, { actionKey, outcome, now: now(), onCreditsCharged: options.onCreditsCharged }),
      );
      if (settled.noticeQueued) await options.deliverNotices?.(tenantId);
      if (settled.excess > 0) {
        const event = { tenantId, actionKey, excessCredits: settled.excess };
        logger.warn(event, "An action cost more than its credit hold");
      }
      return toHeldAction(settled.hold);
    },
    /** Releases every hold whose cost stayed unknown past its deadline. Reading the wallet does the same. */
    releaseOverdue: (tenantId: TenantId): Promise<void> =>
      database.withTenant(tenantId, (tx) => openWallet(tx, now())),
  };
}
