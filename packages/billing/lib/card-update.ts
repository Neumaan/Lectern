import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import type { CheckoutOptions } from "./checkout.ts";
import { requestPaymentMethodUpdate } from "./dodo-records.ts";
import { readSubscriptionState } from "./subscription-state.ts";

export type CardUpdateResult =
  | { status: "open"; url: string }
  | { status: "refused"; reason: "unavailable" | "no_subscription" | "subscription_ended" };

export type SubscriptionActionOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  catalog: () => Promise<{ graceDays?: number | undefined }>;
  selling: (Pick<CheckoutOptions, "dodo" | "returnUrl"> & { cardReturnUrl?: string | undefined }) | undefined;
};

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
    returnUrl: options.selling.cardReturnUrl ?? options.selling.returnUrl,
    idempotencyKey: requestKey,
  });
  return result === undefined ? { status: "refused", reason: "unavailable" } : { status: "open", url: result.url };
}
