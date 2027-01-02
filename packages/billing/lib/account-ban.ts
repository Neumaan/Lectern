import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { lockAccount } from "./accounts.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { setDodoCancelAtPeriodEnd } from "./dodo-records.ts";
import { errorSummary } from "./error-summary.ts";

const liveSubscriptionRowSchema = z.object({
  id: z.string(),
  dodo_subscription_id: z.string(),
  dodo_status: z.string(),
  cancel_at_period_end: z.boolean(),
});

type LiveSubscriptionRow = z.infer<typeof liveSubscriptionRowSchema>;

const accountStatusRowSchema = z.object({
  status: z.enum(["active", "disabled"]),
});

export type AccountBanLogger = {
  warn: (obj: Record<string, unknown>, msg?: string) => void;
};

export type AccountBanOptions = {
  database: Pick<Database, "withTenant">;
  dodo: DodoSettings;
  deadlineMs: number;
  logger?: AccountBanLogger | undefined;
};

export type StopRenewalResult =
  | { stopped: true }
  | { stopped: false; reason: "no_subscription" | "already_stopped" | "dodo_unavailable" };

export type RetryDisabledStopResult = StopRenewalResult | { stopped: false; reason: "not_disabled" };

async function requestBanStop(
  options: AccountBanOptions,
  tenantId: TenantId,
  sub: LiveSubscriptionRow,
): Promise<boolean> {
  try {
    const confirmed = await setDodoCancelAtPeriodEnd(
      options.dodo,
      {
        subscriptionId: sub.dodo_subscription_id,
        cancelAtPeriodEnd: true,
        idempotencyKey: `ban-stop-${sub.dodo_subscription_id}`,
      },
      AbortSignal.timeout(options.deadlineMs),
    );
    if (!confirmed) {
      options.logger?.warn(
        { tenantId, subscriptionId: sub.id },
        "Dodo did not confirm stopping renewal for disabled account",
      );
    }
    return confirmed;
  } catch (error) {
    options.logger?.warn(
      { tenantId, subscriptionId: sub.id, errCode: errorSummary(error) },
      "Failed to stop renewal in Dodo for disabled account",
    );
    return false;
  }
}

async function readLiveSubscription(tx: TenantTransaction): Promise<LiveSubscriptionRow | undefined> {
  const [row] = await tx.execute(
    `SELECT id, dodo_subscription_id, dodo_status, cancel_at_period_end
      FROM app.subscriptions
      WHERE tenant_id = app.current_tenant_id() AND ended_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1`,
  );
  return row === undefined ? undefined : liveSubscriptionRowSchema.parse(row);
}

async function readAccountStatus(tx: TenantTransaction): Promise<"active" | "disabled" | undefined> {
  const [row] = await tx.execute(
    `SELECT u.status
      FROM app.tenants AS t
      JOIN app.users AS u ON u.id = t.owner_user_id
      WHERE t.id = app.current_tenant_id()
      LIMIT 1`,
  );
  return row === undefined ? undefined : accountStatusRowSchema.parse(row).status;
}

/**
 * Stops renewal in Dodo for a disabled account's live subscription without issuing any refund.
 * Calls Dodo outside any database transaction and never throws on Dodo failure so the ban stays committed.
 */
export async function stopRenewalForDisabledAccount(
  options: AccountBanOptions,
  tenantId: TenantId,
): Promise<StopRenewalResult> {
  const sub = await options.database.withTenant(tenantId, readLiveSubscription);
  if (sub === undefined) return { stopped: false, reason: "no_subscription" };
  if (sub.cancel_at_period_end || sub.dodo_status === "cancelled") {
    return { stopped: false, reason: "already_stopped" };
  }

  const confirmed = await requestBanStop(options, tenantId, sub);
  if (!confirmed) return { stopped: false, reason: "dodo_unavailable" };

  await options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    await tx.execute(
      `UPDATE app.subscriptions SET cancel_at_period_end = true
        WHERE tenant_id = app.current_tenant_id() AND id = $1`,
      [sub.id],
    );
  });
  return { stopped: true };
}

/**
 * Retries stopping Dodo renewal during the daily run if the tenant owner's account is currently disabled
 * in `app.users` and still has a live subscription with renewal enabled.
 * Restoring an account never turns renewal back on.
 */
export async function retryDisabledAccountStops(
  options: AccountBanOptions,
  tenantId: TenantId,
): Promise<RetryDisabledStopResult> {
  const precheck = await options.database.withTenant(tenantId, async (tx) => {
    const status = await readAccountStatus(tx);
    if (status !== "disabled") return "not_disabled" as const;
    const sub = await readLiveSubscription(tx);
    if (sub === undefined) return "no_subscription" as const;
    if (sub.cancel_at_period_end || sub.dodo_status === "cancelled") return "already_stopped" as const;
    return "due" as const;
  });
  if (precheck !== "due") return { stopped: false, reason: precheck };
  return stopRenewalForDisabledAccount(options, tenantId);
}
