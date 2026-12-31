import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import type { CheckoutOptions } from "./checkout.ts";
import { requestPaymentMethodUpdate } from "./dodo-records.ts";
import {
  readSubscriptionState,
  setSubscriptionCancellation,
  type CancellationResult,
} from "./subscription-state.ts";

export type CardUpdateResult =
  | { status: "open"; url: string }
  | { status: "refused"; reason: "unavailable" | "no_subscription" | "subscription_ended" };

type SubscriptionActionOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  catalog: () => Promise<{ graceDays?: number | undefined }>;
  selling: Pick<CheckoutOptions, "dodo" | "returnUrl"> | undefined;
};

export async function toggleCancellation(
  options: SubscriptionActionOptions,
  tenantId: TenantId,
  input: { cancelAtPeriodEnd: boolean; requestKey: string },
): Promise<CancellationResult> {
  if (options.selling === undefined) return { status: "refused", reason: "not_available" };
  const catalog = await options.catalog();
  return setSubscriptionCancellation(
    {
      database: options.database,
      dodo: options.selling.dodo,
      deadlineMs: options.selling.dodo.deadlineMs,
      now: options.now,
      graceDays: catalog.graceDays ?? 0,
    },
    tenantId,
    input,
  );
}

export async function openCardUpdate(
  options: SubscriptionActionOptions,
  tenantId: TenantId,
  requestKey: string,
): Promise<CardUpdateResult> {
  if (options.selling === undefined) return { status: "refused", reason: "unavailable" };
  const catalog = await options.catalog();
  const state = await options.database.withTenant(tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: catalog.graceDays ?? 0, now: options.now() }),
  );
  if (state.state === "none" || state.dodoSubscriptionId === undefined) {
    return { status: "refused", reason: "no_subscription" };
  }
  if (state.state === "ended" || state.endedAt !== null) {
    return { status: "refused", reason: "subscription_ended" };
  }
  const result = await requestPaymentMethodUpdate(options.selling.dodo, {
    subscriptionId: state.dodoSubscriptionId,
    returnUrl: options.selling.returnUrl,
    idempotencyKey: requestKey,
  });
  return result === undefined ? { status: "refused", reason: "unavailable" } : { status: "open", url: result.url };
}
