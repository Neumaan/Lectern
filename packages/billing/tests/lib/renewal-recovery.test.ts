import { expect, test } from "vitest";
import { rescheduleDroppedChangeAfterRecovery } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { insertPendingChangeRow, recordRecoveryTerm } from "../plan-change-fixture.ts";
import {
  changeTime,
  followingPeriodEnd,
  periodEnd,
  plusMonthly,
  renewalTestCatalog,
  setupRenewalAccount,
  signupTime,
  startRenewalDodo,
} from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
const recoveredAt = new Date("2027-02-12T10:00:00.000Z");

async function seedDroppedPriceChangeAndRecovery(ctx: Awaited<ReturnType<typeof setupRenewalAccount>>) {
  await insertPendingChangeRow(ctx.database, ctx.tenantId, {
    subscriptionId: ctx.subscriptionId,
    kind: "price_change",
    planKey: "starter",
    intervalMonths: 1,
    usdCents: 1400,
    monthlyCredits: 300,
    productId: "starter-1-old",
    settingsVersion: 3,
    effectiveAt: periodEnd,
    status: "failed",
    at: changeTime,
  });
  await recordRecoveryTerm(ctx.database, ctx.tenantId, {
    orderId: ctx.orderId,
    subscriptionId: ctx.subscriptionId,
    subDodoId: ctx.subDodoId,
    chargedAt: recoveredAt,
    startsAt: periodEnd,
    endsAt: followingPeriodEnd,
  });
}

test("returns unavailable when selling is undefined", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const result = await rescheduleDroppedChangeAfterRecovery(
    {
      database,
      now: () => changeTime,
      catalog: () => Promise.resolve(renewalTestCatalog()),
      selling: undefined,
    },
    tenantId,
  );
  expect(result).toEqual({ status: "skipped", reason: "unavailable" });
}, 30_000);

test("returns not_active without a subscription and no_dropped_change when none failed", async () => {
  const empty = await openAccount(signupTime);
  const fake = await startRenewalDodo();
  const baseOptions = {
    now: () => changeTime,
    catalog: () => Promise.resolve(renewalTestCatalog()),
    selling: { dodo: fake.dodo },
  };
  expect(
    await rescheduleDroppedChangeAfterRecovery({ ...baseOptions, database: empty.database }, empty.tenantId),
  ).toEqual({ status: "skipped", reason: "not_active" });
  const active = await setupRenewalAccount(openAccount, plusMonthly);
  expect(await rescheduleDroppedChangeAfterRecovery(active.options, active.tenantId)).toEqual({
    status: "skipped",
    reason: "no_dropped_change",
  });
  expect(fake.requests).toHaveLength(0);
}, 30_000);

test("reschedules a dropped price change with refreshed catalog price after recovery", async () => {
  const ctx = await setupRenewalAccount(openAccount, plusMonthly, {
    newId: () => "0199f0c0-0000-7000-8000-000000000601",
  });
  await seedDroppedPriceChangeAndRecovery(ctx);
  const options = { ...ctx.options, now: () => recoveredAt };
  const result = await rescheduleDroppedChangeAfterRecovery(options, ctx.tenantId);
  expect(result).toEqual({
    status: "rescheduled",
    pending: {
      kind: "price_change",
      planKey: "starter",
      intervalMonths: 1,
      usdCents: 1500,
      taxIncluded: false,
      monthlyCredits: 300,
      effectiveAt: followingPeriodEnd.toISOString(),
      status: "pending",
      droppedOnFailure: false,
    },
  });
  const scheduled = ctx.fake.scheduled.get(ctx.subDodoId);
  expect(scheduled?.productId).toBe("starter-1");
  expect(scheduled?.effectiveAt).toBe(followingPeriodEnd.toISOString());
  expect(scheduled?.idempotencyKey).toMatch(/^reschedule-/u);
  expect(scheduled?.idempotencyKey).toContain(followingPeriodEnd.toISOString());
  expect(await rescheduleDroppedChangeAfterRecovery(options, ctx.tenantId)).toEqual({
    status: "skipped",
    reason: "no_dropped_change",
  });
}, 30_000);
