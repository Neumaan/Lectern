import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { readSubscriptionState } from "./subscription-state.ts";
import { readHistory, readWallet } from "./wallet.ts";

const defaultKept: readonly ("view" | "delete" | "revoke")[] = ["view", "delete", "revoke"];
const defaultHistoryPageSize = 25;

type CreditsReaderOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  catalog: () => Promise<{
    graceDays?: number | undefined;
    keptActions?: readonly ("view" | "delete" | "revoke")[] | undefined;
  }>;
};

export function toSubscriptionSummary(
  sub: Awaited<ReturnType<typeof readSubscriptionState>>,
  keptActions: readonly ("view" | "delete" | "revoke")[] | undefined,
) {
  if (
    sub.state === "none" ||
    sub.planKey === undefined ||
    sub.intervalMonths === undefined ||
    sub.monthlyCredits === undefined
  ) {
    return undefined;
  }
  return {
    state: sub.state,
    paidAccess: sub.paidAccess,
    planKey: sub.planKey,
    intervalMonths: sub.intervalMonths,
    monthlyCredits: sub.monthlyCredits,
    renewalStatus: sub.renewalStatus,
    ...(sub.periodEnd !== undefined ? { periodEnd: sub.periodEnd.toISOString() } : {}),
    ...(sub.graceEndsAt !== undefined ? { graceEndsAt: sub.graceEndsAt.toISOString() } : {}),
    keptActions: [...(keptActions ?? defaultKept)],
  };
}

export async function readCustomerCredits(
  options: CreditsReaderOptions,
  tenantId: TenantId,
  page: { limit?: number | undefined; before?: string | undefined },
) {
  const catalog = await options.catalog();
  const at = options.now();
  const limit = page.limit ?? defaultHistoryPageSize;
  return options.database.withTenant(tenantId, async (tx) => {
    const wallet = await readWallet(tx, at);
    const history = await readHistory(tx, { limit, before: page.before });
    const sub = await readSubscriptionState(tx, { graceDays: catalog.graceDays ?? 0, now: at });
    const subscription = toSubscriptionSummary(sub, catalog.keptActions);
    return {
      available: wallet.available,
      held: wallet.held,
      checking: wallet.checking.map(({ credits, until }) => ({ credits, until: until.toISOString() })),
      batches: wallet.batches.map((batch) => ({
        ...batch,
        startsAt: batch.startsAt.toISOString(),
        expiresAt: batch.expiresAt.toISOString(),
      })),
      history: {
        entries: history.entries.map((entry) => ({
          id: entry.id,
          kind: entry.kind,
          amount: entry.amount,
          at: entry.at.toISOString(),
          ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
          batch: { source: entry.batch.source, expiresAt: entry.batch.expiresAt.toISOString() },
          ...(entry.action !== undefined ? { action: entry.action } : {}),
        })),
        ...(history.next !== undefined ? { next: history.next } : {}),
      },
      ...(subscription !== undefined ? { subscription } : {}),
    };
  });
}
