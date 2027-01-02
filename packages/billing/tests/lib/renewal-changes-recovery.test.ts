import { expect, test } from "vitest";
import {
  markPendingChangeDroppedOnFailure,
  readPendingChange,
  rescheduleDroppedChangeAfterRecovery,
  scheduleRenewalChange,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { recordRecoveryTerm } from "../plan-change-fixture.ts";
import {
  changeTime,
  followingPeriodEnd,
  periodEnd,
  plusMonthly,
  renewalTestCatalog,
  seedRenewalSub,
  setupRenewalAccount,
  signupTime,
  startRenewalDodo,
} from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
type RenewalCtx = Awaited<ReturnType<typeof setupRenewalAccount>>;

async function dropPendingAndAssertSkipped(ctx: RenewalCtx) {
  ctx.fake.scheduled.delete(ctx.subDodoId);
  const droppedAt = new Date("2027-02-10T10:00:00.000Z");
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) =>
      markPendingChangeDroppedOnFailure(tx, ctx.subscriptionId, droppedAt),
    ),
  ).toBe(true);
  expect(await ctx.database.withTenant(ctx.tenantId, (tx) => readPendingChange(tx))).toEqual({
    kind: "renewal",
    planKey: "starter",
    intervalMonths: 1,
    usdCents: 1500,
    taxIncluded: false,
    monthlyCredits: 300,
    effectiveAt: periodEnd.toISOString(),
    status: "failed",
    droppedOnFailure: true,
  });
  expect(
    await rescheduleDroppedChangeAfterRecovery(
      { ...ctx.options, now: () => new Date("2027-02-11T10:00:00.000Z") },
      ctx.tenantId,
    ),
  ).toEqual({ status: "skipped", reason: "not_active" });
  expect(ctx.fake.scheduled.has(ctx.subDodoId)).toBe(false);
}

async function recoverPendingAndAssertRescheduled(ctx: RenewalCtx) {
  const recoveredAt = new Date("2027-02-12T10:00:00.000Z");
  await recordRecoveryTerm(ctx.database, ctx.tenantId, {
    orderId: ctx.orderId,
    subscriptionId: ctx.subscriptionId,
    subDodoId: ctx.subDodoId,
    chargedAt: recoveredAt,
    startsAt: periodEnd,
    endsAt: followingPeriodEnd,
  });
  expect(
    await rescheduleDroppedChangeAfterRecovery({ ...ctx.options, now: () => recoveredAt }, ctx.tenantId),
  ).toEqual({
    status: "rescheduled",
    pending: {
      kind: "renewal",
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
  expect(ctx.fake.scheduled.get(ctx.subDodoId)).toMatchObject({
    productId: "starter-1",
    prorationBillingMode: "full_immediately",
    effectiveAt: followingPeriodEnd.toISOString(),
  });
  expect(ctx.fake.scheduled.get(ctx.subDodoId)?.idempotencyKey).toContain(followingPeriodEnd.toISOString());
  expect(
    await rescheduleDroppedChangeAfterRecovery({ ...ctx.options, now: () => recoveredAt }, ctx.tenantId),
  ).toEqual({ status: "skipped", reason: "no_dropped_change" });
}

test("renewal failure marks change dropped and recovery payment reschedules it for the following renewal", async () => {
  const ctx = await setupRenewalAccount(openAccount, plusMonthly, {
    newId: () => "0199f0c0-0000-7000-8000-000000000499",
  });
  const scheduled = await scheduleRenewalChange(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000408",
    planKey: "starter",
    intervalMonths: 1,
  });
  expect(scheduled.status).toBe("ok");
  await dropPendingAndAssertSkipped(ctx);
  await recoverPendingAndAssertRescheduled(ctx);
}, 30_000);

async function assertIneligibleRenewalAccounts(base: {
  now: () => Date;
  catalog: () => Promise<ReturnType<typeof renewalTestCatalog>>;
  selling: { dodo: Awaited<ReturnType<typeof startRenewalDodo>>["dodo"] };
}) {
  const ineligible = [
    {
      seed: { periodEnd: new Date("2027-01-17T09:00:00.000Z"), dodoStatus: "on_hold", renewalFailed: true },
      key: "0199f0c0-0000-7000-8000-000000000410",
      reason: "in_grace",
    },
    { seed: { cancelAtPeriodEnd: true }, key: "0199f0c0-0000-7000-8000-000000000411", reason: "cancellation_set" },
    {
      seed: { dodoStatus: "cancelled", endedAt: new Date("2027-01-15T09:00:00.000Z") },
      key: "0199f0c0-0000-7000-8000-000000000412",
      reason: "ended",
    },
  ];
  for (const item of ineligible) {
    const account = await openAccount(signupTime);
    await seedRenewalSub(account.database, account.tenantId, { ...plusMonthly, ...item.seed });
    expect(
      await scheduleRenewalChange({ ...base, database: account.database }, account.tenantId, {
        requestKey: item.key,
        planKey: "starter",
        intervalMonths: 1,
      }),
    ).toEqual({ status: "refused", reason: item.reason });
  }
}

test("refuses grace, cancellation set, ended, same plan, upgrade, and hidden targets", async () => {
  const fake = await startRenewalDodo();
  const base = {
    now: () => changeTime,
    catalog: () => Promise.resolve(renewalTestCatalog()),
    selling: { dodo: fake.dodo },
  };
  await assertIneligibleRenewalAccounts(base);
  const active = await openAccount(signupTime);
  await seedRenewalSub(active.database, active.tenantId, plusMonthly);
  for (const target of [
    { key: "0199f0c0-0000-7000-8000-000000000413", planKey: "plus", reason: "same_plan" },
    { key: "0199f0c0-0000-7000-8000-000000000414", planKey: "pro", reason: "not_renewal_change" },
    { key: "0199f0c0-0000-7000-8000-000000000415", planKey: "hidden", reason: "not_available" },
  ]) {
    expect(
      await scheduleRenewalChange({ ...base, database: active.database }, active.tenantId, {
        requestKey: target.key,
        planKey: target.planKey,
        intervalMonths: 1,
      }),
    ).toEqual({ status: "refused", reason: target.reason });
  }
  expect(fake.requests).toHaveLength(0);
}, 30_000);
