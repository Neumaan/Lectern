import { syncPurchase, type SyncOptions, type SyncTarget, type WebhookRecord } from "./sync.ts";

export type OperationsOptions = SyncOptions;

/** Operations used by webhooks, timers, settings checks and owner commands. */
export function createOperations(options: OperationsOptions) {
  return {
    /** Reads Dodo's current state for a payment or subscription and applies it inside one tenant transaction. */
    syncPurchase(target: SyncTarget, webhook?: WebhookRecord) {
      return syncPurchase(options, target, webhook);
    },
  };
}
