import { runDailyBillingPass, type DailyRunOptions } from "./daily-run.ts";
import { reconcilePriceChangeForTenant, type PriceChangeOptions } from "./price-changes.ts";
import { syncPurchase, type SyncOptions, type SyncTarget, type WebhookRecord } from "./sync.ts";

export type OperationsOptions = SyncOptions;

/** Operations used by webhooks, timers, settings checks and owner commands. */
export function createOperations(options: OperationsOptions) {
  return {
    /** Reads Dodo's current state for a payment or subscription and applies it inside one tenant transaction. */
    syncPurchase(target: SyncTarget, webhook?: WebhookRecord) {
      return syncPurchase(options, target, webhook);
    },
    /** Runs the daily billing reconciliation pass at most once per UTC date. */
    runDailyPass(
      overrides: Partial<
        Omit<DailyRunOptions, "database" | "operationsTenantId" | "dodo" | "deadlineMs" | "now">
      > = {},
    ) {
      return runDailyBillingPass({ ...options, ...overrides }, options.now());
    },
    /** Reconciles one account's renewing subscription price and monthly credits against published settings. */
    reconcilePriceChange(
      tenantId: Parameters<typeof reconcilePriceChangeForTenant>[1],
      priceOptions: Omit<PriceChangeOptions, "database" | "now">,
    ) {
      return reconcilePriceChangeForTenant(
        { database: options.database, now: options.now, ...priceOptions },
        tenantId,
      );
    },
  };
}
