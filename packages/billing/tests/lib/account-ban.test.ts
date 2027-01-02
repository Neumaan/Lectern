import { applyClerkAccountStatus } from "@acme/db";
import { expect, test } from "vitest";
import {
  addUtcMonths,
  retryDisabledAccountStops,
  stopRenewalForDisabledAccount,
  type AccountBanLogger,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { defaultOpsTenantId, setupSyncedSubscriber } from "../dodo-records-fixture.ts";
import { readSubState } from "../plan-change-assertions.ts";

const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const eventBaseMs = Date.UTC(2027, 0, 15, 9, 0, 0);
const requestKey = (n: number) => `0199f0c0-0000-4000-8100-${String(n).padStart(12, "0")}`;

function createTestLogger() {
  const warnings: { msg: string | undefined; meta: Record<string, unknown> }[] = [];
  const logger: AccountBanLogger = {
    warn: (obj, msg) => {
      warnings.push({ msg, meta: obj });
    },
  };
  return { logger, warnings };
}

const setupSubscriber = (opts: {
  keyNumber: number;
  suffix: string;
  cancelAtPeriodEnd?: boolean;
  dodoStatus?: "active" | "cancelled";
}) =>
  setupSyncedSubscriber({
    openAccount,
    anchor: jan10,
    end: feb10,
    requestKey: requestKey(opts.keyNumber),
    subId: `sub_${opts.suffix}`,
    payId: `pay_${opts.suffix}`,
    graceDays: 7,
    dodoOverrides: { deadlineMs: 2_000, maxAttempts: 1, baseBackoffMs: 5, maxBackoffMs: 10 },
    ...(opts.cancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: opts.cancelAtPeriodEnd } : {}),
    ...(opts.dodoStatus !== undefined ? { subStatus: opts.dodoStatus } : {}),
  });

async function setAccountStatus(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  subject: string,
  status: "active" | "disabled",
  timestamp: number,
) {
  await database.withTenant(defaultOpsTenantId, (tx) =>
    applyClerkAccountStatus(tx, { subject, eventType: "user.updated", status, timestamp, updatedAt: timestamp }),
  );
}

test("disabling an account stops renewal in Dodo and locally without issuing a refund", async () => {
  const ctx = await setupSubscriber({ keyNumber: 1, suffix: "ban1" });
  const { logger, warnings } = createTestLogger();
  await setAccountStatus(ctx.database, ctx.label, "disabled", eventBaseMs);
  expect(
    await stopRenewalForDisabledAccount(
      { database: ctx.database, dodo: ctx.dodoOptions, deadlineMs: 2_000, logger },
      ctx.tenantId,
    ),
  ).toEqual({ stopped: true });
  expect(warnings).toEqual([]);
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  expect(ctx.dodo.records.payments.get(ctx.payId)?.refunds).toEqual([]);
  const [subRow] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT cancel_at_period_end, dodo_status FROM app.subscriptions WHERE dodo_subscription_id = $1", [
      ctx.subId,
    ]),
  );
  expect(subRow).toEqual({ cancel_at_period_end: true, dodo_status: "active" });
  const [paymentRow] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT refund_status FROM app.payments WHERE dodo_payment_id = $1", [ctx.payId]),
  );
  expect(paymentRow).toEqual({ refund_status: null });
}, 30_000);

test("when Dodo returns 503 the ban commits cleanly and daily retry stops renewal once Dodo recovers", async () => {
  const ctx = await setupSubscriber({ keyNumber: 2, suffix: "ban2" });
  const { logger, warnings } = createTestLogger();
  const options = { database: ctx.database, dodo: ctx.dodoOptions, deadlineMs: 2_000, logger };
  await setAccountStatus(ctx.database, ctx.label, "disabled", eventBaseMs);
  ctx.dodo.records.failures.set(`/subscriptions/${ctx.subId}`, 503);
  expect(await stopRenewalForDisabledAccount(options, ctx.tenantId)).toEqual({
    stopped: false,
    reason: "dodo_unavailable",
  });
  expect(warnings).toHaveLength(1);
  expect(warnings[0]?.msg).toBe("Failed to stop renewal in Dodo for disabled account");
  expect([warnings[0]?.meta["tenantId"], warnings[0]?.meta["errCode"]]).toEqual([ctx.tenantId, "UPSTREAM_ERROR"]);
  const [statusRow] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute(
      `SELECT u.status FROM app.tenants AS t JOIN app.users AS u ON u.id = t.owner_user_id WHERE t.id = app.current_tenant_id()`,
    ),
  );
  expect(statusRow).toEqual({ status: "disabled" });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(false);
  const [subBefore] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT cancel_at_period_end FROM app.subscriptions WHERE dodo_subscription_id = $1", [ctx.subId]),
  );
  expect(subBefore).toEqual({ cancel_at_period_end: false });
  ctx.dodo.records.failures.delete(`/subscriptions/${ctx.subId}`);
  expect(await retryDisabledAccountStops(options, ctx.tenantId)).toEqual({ stopped: true });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  const [subAfter] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT cancel_at_period_end FROM app.subscriptions WHERE dodo_subscription_id = $1", [ctx.subId]),
  );
  expect(subAfter).toEqual({ cancel_at_period_end: true });
}, 30_000);

async function readCancelFlag(ctx: Awaited<ReturnType<typeof setupSubscriber>>) {
  const [row] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT cancel_at_period_end FROM app.subscriptions WHERE dodo_subscription_id = $1", [ctx.subId]),
  );
  return row;
}

test("restoring a disabled account leaves renewal off until the customer turns it back on", async () => {
  const ctx = await setupSubscriber({ keyNumber: 3, suffix: "ban3" });
  const { logger } = createTestLogger();
  const options = { database: ctx.database, dodo: ctx.dodoOptions, deadlineMs: 2_000, logger };
  await setAccountStatus(ctx.database, ctx.label, "disabled", eventBaseMs);
  expect(await stopRenewalForDisabledAccount(options, ctx.tenantId)).toEqual({ stopped: true });
  await setAccountStatus(ctx.database, ctx.label, "active", eventBaseMs + 60_000);
  const readsBeforeRetry = ctx.dodo.records.reads.length;
  expect(await retryDisabledAccountStops(options, ctx.tenantId)).toEqual({
    stopped: false,
    reason: "not_disabled",
  });
  expect(ctx.dodo.records.reads.length).toBe(readsBeforeRetry);
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  expect(await readSubState(ctx.database, ctx.tenantId, jan10)).toMatchObject({
    state: "ending",
    paidAccess: true,
    renewalStatus: "cancelled",
  });
  expect(await readCancelFlag(ctx)).toEqual({ cancel_at_period_end: true });
}, 30_000);

test("already-stopped, cancelled, and no-subscription accounts are safe no-ops", async () => {
  const noSub = await openAccount(jan10);
  const alreadyEnding = await setupSubscriber({ keyNumber: 4, suffix: "ban4", cancelAtPeriodEnd: true });
  const alreadyCancelled = await setupSubscriber({ keyNumber: 5, suffix: "ban5", dodoStatus: "cancelled" });
  const { logger } = createTestLogger();
  await setAccountStatus(noSub.database, noSub.label, "disabled", eventBaseMs);
  expect(
    await stopRenewalForDisabledAccount(
      { database: noSub.database, dodo: alreadyEnding.dodoOptions, deadlineMs: 2_000, logger },
      noSub.tenantId,
    ),
  ).toEqual({ stopped: false, reason: "no_subscription" });
  await setAccountStatus(alreadyEnding.database, alreadyEnding.label, "disabled", eventBaseMs);
  const endingReadsBefore = alreadyEnding.dodo.records.reads.length;
  expect(
    await stopRenewalForDisabledAccount(
      { database: alreadyEnding.database, dodo: alreadyEnding.dodoOptions, deadlineMs: 2_000, logger },
      alreadyEnding.tenantId,
    ),
  ).toEqual({ stopped: false, reason: "already_stopped" });
  expect(alreadyEnding.dodo.records.reads.length).toBe(endingReadsBefore);
  await setAccountStatus(alreadyCancelled.database, alreadyCancelled.label, "disabled", eventBaseMs);
  const cancelledReadsBefore = alreadyCancelled.dodo.records.reads.length;
  expect(
    await retryDisabledAccountStops(
      { database: alreadyCancelled.database, dodo: alreadyCancelled.dodoOptions, deadlineMs: 2_000, logger },
      alreadyCancelled.tenantId,
    ),
  ).toEqual({ stopped: false, reason: "already_stopped" });
  expect(alreadyCancelled.dodo.records.reads.length).toBe(cancelledReadsBefore);
}, 30_000);
