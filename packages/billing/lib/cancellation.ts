import type { TenantId } from "@acme/ids";
import type { SubscriptionActionOptions } from "./card-update.ts";
import { setSubscriptionCancellation, type CancellationResult } from "./subscription-state.ts";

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
