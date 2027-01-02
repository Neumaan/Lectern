import { ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { readPendingChange, readWallet, removePendingChange, scheduleRenewalChange } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { readSingleTerm, readSubState } from "../plan-change-assertions.ts";
import {
  annualPeriodEnd,
  changeTime,
  periodEnd,
  plusMonthly,
  setupRenewalAccount,
} from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
const starterMonthly = { planKey: "starter", intervalMonths: 1 } as const;

test("downgrading Plus to Starter schedules at renewal and keeps credits, access, price and terms unchanged", async () => {
  const { tenantId, database, subscriptionId, subDodoId, fake, options } = await setupRenewalAccount(openAccount);
  const requestKey = "0199f0c0-0000-7000-8000-000000000401";
  const result = await scheduleRenewalChange(options, tenantId, { requestKey, ...starterMonthly });
  expect(result).toEqual({
    status: "ok",
    pending: {
      kind: "renewal",
      planKey: "starter",
      intervalMonths: 1,
      usdCents: 1500,
      taxIncluded: false,
      monthlyCredits: 300,
      effectiveAt: periodEnd.toISOString(),
      status: "pending",
      droppedOnFailure: false,
    },
  });
  for (const s of ["starter-1", "productId"]) expect(JSON.stringify(result)).not.toContain(s);
  expect(fake.scheduled.get(subDodoId)).toEqual({
    productId: "starter-1",
    prorationBillingMode: "full_immediately",
    effectiveAt: periodEnd.toISOString(),
    idempotencyKey: `renewal-${subscriptionId}-${requestKey}`,
  });
  const sub = await readSubState(database, tenantId, changeTime);
  expect([sub.state, sub.paidAccess, sub.planKey, sub.intervalMonths, sub.monthlyCredits]).toEqual([
    "active",
    true,
    "plus",
    1,
    750,
  ]);
  expect(await readSingleTerm(database, tenantId)).toEqual({ plan_key: "plus", usd_cents: 2900, credits: 750 });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, changeTime))).available).toBe(750);
}, 30_000);

test("shortening annual Plus to monthly Plus schedules at the annual renewal date", async () => {
  const { tenantId, database, subDodoId, fake, options } = await setupRenewalAccount(openAccount, {
    planKey: "plus",
    intervalMonths: 12,
    monthlyCredits: 750,
    usdCents: 28800,
    productId: "plus-12",
  });
  const result = await scheduleRenewalChange(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000402",
    planKey: "plus",
    intervalMonths: 1,
  });
  expect(result).toEqual({
    status: "ok",
    pending: {
      kind: "renewal",
      planKey: "plus",
      intervalMonths: 1,
      usdCents: 2900,
      taxIncluded: false,
      monthlyCredits: 750,
      effectiveAt: annualPeriodEnd.toISOString(),
      status: "pending",
      droppedOnFailure: false,
    },
  });
  expect(fake.scheduled.get(subDodoId)?.productId).toBe("plus-1");
  expect(fake.scheduled.get(subDodoId)?.effectiveAt).toBe(annualPeriodEnd.toISOString());
  const sub = await readSubState(database, tenantId, changeTime);
  expect([sub.planKey, sub.intervalMonths, sub.monthlyCredits]).toEqual(["plus", 12, 750]);
}, 30_000);

async function assertIdempotentAndConflictingKey(
  ctx: Awaited<ReturnType<typeof setupRenewalAccount>>,
  requestKey: string,
) {
  const first = await scheduleRenewalChange(ctx.options, ctx.tenantId, {
    requestKey,
    planKey: "plus",
    intervalMonths: 1,
  });
  expect(first.status).toBe("ok");
  const countBeforeRepeat = ctx.fake.requests.length;
  expect(
    await scheduleRenewalChange(ctx.options, ctx.tenantId, {
      requestKey,
      planKey: "plus",
      intervalMonths: 1,
    }),
  ).toEqual(first);
  expect(ctx.fake.requests.length).toBe(countBeforeRepeat);
  await expect(
    scheduleRenewalChange(ctx.options, ctx.tenantId, { requestKey, ...starterMonthly }),
  ).rejects.toThrow(ValidationFailure);
}

test("replacing, repeating and competing requests leave strictly one pending change in Lectern and Dodo", async () => {
  const ctx = await setupRenewalAccount(openAccount, {
    planKey: "pro",
    intervalMonths: 1,
    monthlyCredits: 1800,
    usdCents: 5900,
    productId: "pro-1",
  });
  await assertIdempotentAndConflictingKey(ctx, "0199f0c0-0000-7000-8000-000000000403");
  const [raceA, raceB] = await Promise.all([
    scheduleRenewalChange(ctx.options, ctx.tenantId, {
      requestKey: "0199f0c0-0000-7000-8000-000000000404",
      planKey: "plus",
      intervalMonths: 1,
    }),
    scheduleRenewalChange(ctx.options, ctx.tenantId, {
      requestKey: "0199f0c0-0000-7000-8000-000000000405",
      ...starterMonthly,
    }),
  ]);
  expect([raceA.status, raceB.status]).toEqual(["ok", "ok"]);
  const rows = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT target_plan_key, target_dodo_product_id, status FROM app.pending_plan_changes"),
  );
  expect(rows).toHaveLength(1);
  expect(ctx.fake.scheduled.size).toBe(1);
  expect(ctx.fake.scheduled.get(ctx.subDodoId)?.productId).toBe(rows[0]?.["target_dodo_product_id"]);
}, 30_000);

test("removing a pending change deletes it in Lectern and Dodo and repeating removal is safe", async () => {
  const { tenantId, database, subDodoId, fake, options } = await setupRenewalAccount(openAccount, plusMonthly);
  await scheduleRenewalChange(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000406",
    ...starterMonthly,
  });
  expect(fake.scheduled.has(subDodoId)).toBe(true);
  expect(await removePendingChange(options, tenantId, "0199f0c0-0000-7000-8000-000000000407")).toEqual({
    status: "ok",
    removed: true,
  });
  expect(fake.scheduled.has(subDodoId)).toBe(false);
  expect(await database.withTenant(tenantId, (tx) => readPendingChange(tx))).toBeUndefined();
  expect(await removePendingChange(options, tenantId, "0199f0c0-0000-7000-8000-000000000407")).toEqual({
    status: "ok",
    removed: false,
  });
}, 30_000);
