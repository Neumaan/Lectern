import { expect, test } from "vitest";
import {
  previewAnnualUpgrade,
  proratedCreditDelta,
  readSubscriptionState,
  readWallet,
  startAnnualUpgrade,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  annualRenewalEnd,
  monthOneStart,
  monthTwoStart,
  readWalletBatches,
  setupAnnualUpgradeAccount,
  signupTime,
} from "./annual-upgrade-fixture.ts";

const openAccount = provisionedAccounts();
const plusAnnual = { planKey: "plus", intervalMonths: 12 } as const;

test("proratedCreditDelta rounds up exact remaining fraction and clamps invalid or past windows", () => {
  const start = new Date("2027-01-10T09:00:00.000Z");
  const end = new Date("2027-02-10T09:00:00.000Z");
  const calc = (targetMonthlyCredits: number, now: Date, currentMonthlyCredits = 300) =>
    proratedCreditDelta({
      currentMonthlyCredits,
      targetMonthlyCredits,
      monthStartsAt: start,
      monthEndsAt: end,
      now,
    });
  expect(calc(750, start)).toBe(450);
  expect(calc(750, new Date(start.getTime() + (end.getTime() - start.getTime()) / 2))).toBe(225);
  expect(calc(750, new Date("2027-02-10T08:50:00.000Z"))).toBe(1);
  expect(calc(750, end)).toBe(0);
  expect(calc(300, start, 750)).toBe(0);
});

async function assertPreviewPayload(ctx: Awaited<ReturnType<typeof setupAnnualUpgradeAccount>>) {
  const preview = await previewAnnualUpgrade(ctx.options, ctx.tenantId, plusAnnual);
  expect(preview).toEqual({
    status: "ok",
    chargeCents: 13_200,
    taxCents: 1_320,
    totalCents: 14_520,
    currency: "USD",
    taxIncluded: false,
    keptCredits: 200,
    addedCredits: 450,
    totalCreditsAfter: 650,
    nextMonthCredits: 750,
    renewalDate: annualRenewalEnd.toISOString(),
  });
  for (const s of ["plus-12", "starter-12", "productId"]) expect(JSON.stringify(preview)).not.toContain(s);
  const previewCall = ctx.fake.requests.find((req) => req.path.endsWith("/change-plan/preview"));
  expect(JSON.parse(previewCall?.body ?? "{}")).toEqual({
    product_id: "plus-12",
    quantity: 1,
    proration_billing_mode: "prorated_immediately_keep_cycle",
  });
}

test("start of year with 11 months left previews and charges ~$132 before tax and keeps renewal date unchanged", async () => {
  const ctx = await setupAnnualUpgradeAccount(openAccount);
  await assertPreviewPayload(ctx);
  const requestKey = "0199f0c0-0000-7000-8000-000000000401";
  const started = await startAnnualUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusAnnual });
  expect(started).toEqual({
    status: "ok",
    renewalDate: annualRenewalEnd.toISOString(),
    addedCredits: 450,
    totalCreditsAfter: 650,
    nextMonthCredits: 750,
  });
  const changeCall = ctx.fake.requests.find((req) => req.path.endsWith("/change-plan"));
  expect(JSON.parse(changeCall?.body ?? "{}")).toEqual({
    product_id: "plus-12",
    quantity: 1,
    proration_billing_mode: "prorated_immediately_keep_cycle",
    on_payment_failure: "prevent_change",
  });
  const sub = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: monthOneStart }),
  );
  expect([sub.planKey, sub.intervalMonths, sub.monthlyCredits, sub.periodEnd?.toISOString()]).toEqual([
    "plus",
    12,
    750,
    annualRenewalEnd.toISOString(),
  ]);
  expect(await startAnnualUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusAnnual })).toEqual(started);
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, monthOneStart))).available).toBe(650);
}, 30_000);

async function assertLateUpgradeWallets(
  database: Awaited<ReturnType<typeof setupAnnualUpgradeAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof setupAnnualUpgradeAccount>>["tenantId"],
  tenMinutesBeforeEnd: Date,
) {
  expect((await readWalletBatches(database, tenantId, tenMinutesBeforeEnd)).batches).toEqual([
    { source: "plan", remaining: 200, expiresAt: monthOneStart.toISOString() },
    { source: "upgrade", remaining: 1, expiresAt: monthOneStart.toISOString() },
  ]);
  const atNextMonth = await readWalletBatches(database, tenantId, monthOneStart);
  expect(atNextMonth.available).toBe(750);
  expect(atNextMonth.batches).toEqual([
    { source: "plan", remaining: 750, expiresAt: monthTwoStart.toISOString() },
  ]);
  const fiveAfter = new Date("2027-02-10T09:05:00.000Z");
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, fiveAfter))).available).toBe(750);
  const [countRow] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants WHERE source_kind = 'plan' AND amount = 750"),
  );
  expect(countRow?.["n"]).toBe(1);
}

test("upgrade minutes before a credit month ends adds a tiny prorated delta and next month grants full new amount once", async () => {
  const tenMinutesBeforeEnd = new Date("2027-02-10T08:50:00.000Z");
  const ctx = await setupAnnualUpgradeAccount(openAccount, {
    now: tenMinutesBeforeEnd,
    seed: { remainingCredits: 200, monthStartsAt: signupTime, monthEndsAt: monthOneStart, monthKey: "2027-01-10" },
  });
  ctx.fake.setChangeMode({
    kind: "succeed",
    paymentId: `pay_ann_late_${ctx.subDodoId}`,
    totalCents: 13_200,
    taxCents: 0,
    chargedAt: tenMinutesBeforeEnd,
  });
  const result = await startAnnualUpgrade(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000402",
    ...plusAnnual,
  });
  expect(result).toEqual({
    status: "ok",
    renewalDate: annualRenewalEnd.toISOString(),
    addedCredits: 1,
    totalCreditsAfter: 201,
    nextMonthCredits: 750,
  });
  await assertLateUpgradeWallets(ctx.database, ctx.tenantId, tenMinutesBeforeEnd);
}, 30_000);

async function runAnchoredDoubleUpgrade(
  ctx: Awaited<ReturnType<typeof setupAnnualUpgradeAccount>>,
  dates: { mar15: Date; jan31Next: Date },
) {
  const firstUpgrade = await startAnnualUpgrade(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000410",
    ...plusAnnual,
  });
  expect(firstUpgrade).toMatchObject({ status: "ok", renewalDate: dates.jan31Next.toISOString() });
  ctx.fake.setChangeMode({
    kind: "succeed",
    paymentId: `pay_ann_mar_${ctx.subDodoId}`,
    totalCents: 24_000,
    taxCents: 0,
    chargedAt: dates.mar15,
  });
  const secondUpgrade = await startAnnualUpgrade({ ...ctx.options, now: () => dates.mar15 }, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000411",
    planKey: "pro",
    intervalMonths: 12,
  });
  expect(secondUpgrade).toMatchObject({ status: "ok", renewalDate: dates.jan31Next.toISOString() });
}

test("Jan 31 annual purchase upgraded on Feb 15 keeps month boundaries anchored on Jan 31 -> Feb 28 -> Mar 31", async () => {
  const jan31 = new Date("2027-01-31T09:00:00.000Z");
  const feb15 = new Date("2027-02-15T09:00:00.000Z");
  const feb28 = new Date("2027-02-28T09:00:00.000Z");
  const mar15 = new Date("2027-03-15T09:00:00.000Z");
  const mar31 = new Date("2027-03-31T09:00:00.000Z");
  const jan31Next = new Date("2028-01-31T09:00:00.000Z");
  const ctx = await setupAnnualUpgradeAccount(openAccount, {
    now: feb15,
    seed: {
      signupTime: jan31,
      periodEnd: jan31Next,
      remainingCredits: 200,
      monthStartsAt: jan31,
      monthEndsAt: feb28,
      monthKey: "2027-01-31",
    },
    dodoOpts: { previousBillingDate: jan31, nextBillingDate: jan31Next, chargedAt: feb15 },
  });
  await runAnchoredDoubleUpgrade(ctx, { mar15, jan31Next });
  const terms = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT plan_key, starts_at, ends_at FROM app.subscription_terms ORDER BY starts_at"),
  );
  expect(terms).toEqual([
    { plan_key: "starter", starts_at: jan31, ends_at: feb28 },
    { plan_key: "plus", starts_at: feb28, ends_at: mar31 },
    { plan_key: "pro", starts_at: mar31, ends_at: jan31Next },
  ]);
  const upgradeGrants = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT expires_at FROM app.credit_grants WHERE source_kind = 'upgrade' ORDER BY expires_at"),
  );
  expect(upgradeGrants).toEqual([{ expires_at: feb28 }, { expires_at: mar31 }]);
}, 30_000);
