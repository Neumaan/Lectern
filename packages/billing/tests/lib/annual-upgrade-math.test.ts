import { expect, test } from "vitest";
import {
  addUtcMonths,
  defaultMinimumChargeCents,
  previewAnnualUpgrade,
  proratedCreditDelta,
  startAnnualUpgrade,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  annualRenewalEnd,
  monthTwoStart,
  readWalletBatches,
  setupAnnualUpgradeAccount,
} from "./annual-upgrade-fixture.ts";

const openAccount = provisionedAccounts();
const plusAnnual = { planKey: "plus", intervalMonths: 12 } as const;
const monthThreeStart = addUtcMonths(monthTwoStart, 1);

test("defaultMinimumChargeCents is 50 and proratedCreditDelta handles boundary windows", () => {
  const start = new Date("2027-03-10T09:00:00.000Z");
  const end = new Date("2027-04-10T09:00:00.000Z");
  const delta = (now: Date, monthEndsAt = end, current = 300, target = 750) =>
    proratedCreditDelta({
      currentMonthlyCredits: current,
      targetMonthlyCredits: target,
      monthStartsAt: start,
      monthEndsAt,
      now,
    });
  expect(defaultMinimumChargeCents).toBe(50);
  expect(delta(new Date("2027-03-01T00:00:00.000Z"))).toBe(450);
  expect(delta(new Date(end.getTime() - 1))).toBe(1);
  expect(delta(start, start)).toBe(0);
  expect(delta(start, new Date(start.getTime() - 1000))).toBe(0);
  expect(delta(start, end, 750, 750)).toBe(0);
});

async function setupMidMonthUpgrade(midpoint: Date) {
  return setupAnnualUpgradeAccount(openAccount, {
    now: midpoint,
    seed: {
      remainingCredits: 180,
      monthStartsAt: monthTwoStart,
      monthEndsAt: monthThreeStart,
      monthKey: "2027-03-10",
    },
    dodoOpts: { chargedAt: midpoint },
  });
}

test("mid-month annual upgrade computes prorated credit delta anchored to next month boundary", async () => {
  const midpoint = new Date((monthTwoStart.getTime() + monthThreeStart.getTime()) / 2);
  const ctx = await setupMidMonthUpgrade(midpoint);
  expect(await previewAnnualUpgrade(ctx.options, ctx.tenantId, plusAnnual)).toMatchObject({
    status: "ok",
    keptCredits: 180,
    addedCredits: 225,
    totalCreditsAfter: 405,
    nextMonthCredits: 750,
    renewalDate: annualRenewalEnd.toISOString(),
  });
  const started = await startAnnualUpgrade(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000901",
    ...plusAnnual,
  });
  expect(started).toEqual({
    status: "ok",
    renewalDate: annualRenewalEnd.toISOString(),
    addedCredits: 225,
    totalCreditsAfter: 405,
    nextMonthCredits: 750,
  });
  const wallet = await readWalletBatches(ctx.database, ctx.tenantId, midpoint);
  const exp = monthThreeStart.toISOString();
  expect(wallet.available).toBe(405);
  expect(wallet.batches.some((b) => b.source === "upgrade" && b.remaining === 225 && b.expiresAt === exp)).toBe(
    true,
  );
}, 30_000);

test("previewAnnualUpgrade returns below_minimum when charge is below defaultMinimumChargeCents", async () => {
  const ctx = await setupAnnualUpgradeAccount(openAccount);
  ctx.fake.setPreview({
    total_amount: 54,
    tax: 5,
    currency: "USD",
    next_billing_date: annualRenewalEnd.toISOString(),
  });
  const preview = await previewAnnualUpgrade(ctx.options, ctx.tenantId, plusAnnual);
  expect(preview).toEqual({
    status: "below_minimum",
    offerAtRenewal: true,
    renewalDate: annualRenewalEnd.toISOString(),
    keptCredits: 200,
    nextMonthCredits: 750,
  });
}, 30_000);
