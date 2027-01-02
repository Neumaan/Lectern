import { defaultProviders } from "@acme/config";
import { expect, test } from "vitest";
import { previewAnnualUpgrade, startAnnualUpgrade } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { assertActionRequired, assertFailedUpgrade, readSubState } from "../plan-change-assertions.ts";
import { assertUpgradeRefusalCases } from "../plan-change-fixture.ts";
import {
  annualRenewalEnd,
  monthOneStart,
  monthTwoStart,
  setupAnnualUpgradeAccount,
  signupTime,
} from "./annual-upgrade-fixture.ts";

const openAccount = provisionedAccounts();
const plusAnnual = { planKey: "plus", intervalMonths: 12 } as const;

test("prorated charge below Dodo's 50-cent minimum before tax returns below_minimum with renewal fallback", async () => {
  const { tenantId, fake, options } = await setupAnnualUpgradeAccount(openAccount);
  fake.setPreview({ total_amount: 59, tax: 10, currency: "USD" });
  const preview = await previewAnnualUpgrade(options, tenantId, plusAnnual);
  expect(preview).toEqual({
    status: "below_minimum",
    offerAtRenewal: true,
    renewalDate: annualRenewalEnd.toISOString(),
    keptCredits: 200,
    nextMonthCredits: 750,
  });
}, 30_000);

test("failed payment keeps old annual plan, terms and credits and cancels pending change on Dodo", async () => {
  const { tenantId, database, subDodoId, fake, options } = await setupAnnualUpgradeAccount(openAccount);
  fake.setChangeMode({ kind: "fail_http", status: 402 });
  const result = await startAnnualUpgrade(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000403",
    ...plusAnnual,
  });
  const sub = await assertFailedUpgrade(database, tenantId, {
    subDodoId,
    requests: fake.requests,
    now: monthOneStart,
    result,
  });
  expect([sub.planKey, sub.intervalMonths, sub.monthlyCredits, sub.periodEnd?.toISOString()]).toEqual([
    "starter",
    12,
    300,
    annualRenewalEnd.toISOString(),
  ]);
}, 30_000);

type AnnualRefusalSeed = {
  monthStartsAt: Date;
  monthEndsAt: Date;
  monthKey: string;
  cancelAtPeriodEnd?: boolean;
  periodEnd?: Date;
  dodoStatus?: string;
  renewalFailed?: boolean;
};

const refusalCases: readonly {
  seed: AnnualRefusalSeed;
  salesOpen: boolean;
  mode: "preview" | "start";
  key: string;
  reason: string;
}[] = [
  {
    seed: {
      monthStartsAt: signupTime,
      monthEndsAt: new Date("2027-02-09T09:00:00.000Z"),
      monthKey: "2027-01-10",
      periodEnd: new Date("2027-02-09T09:00:00.000Z"),
      dodoStatus: "on_hold",
      renewalFailed: true,
    },
    salesOpen: true,
    mode: "preview" as const,
    key: "0199f0c0-0000-7000-8000-000000000400",
    reason: "in_grace",
  },
  {
    seed: {
      monthStartsAt: monthOneStart,
      monthEndsAt: monthTwoStart,
      monthKey: "2027-02-10",
      cancelAtPeriodEnd: true,
    },
    salesOpen: true,
    mode: "start" as const,
    key: "0199f0c0-0000-7000-8000-000000000404",
    reason: "cancellation_set",
  },
  {
    seed: { monthStartsAt: monthOneStart, monthEndsAt: monthTwoStart, monthKey: "2027-02-10" },
    salesOpen: false,
    mode: "start" as const,
    key: "0199f0c0-0000-7000-8000-000000000405",
    reason: "sales_closed",
  },
];

test("owner in grace, with cancellation set, or while sales are closed is refused", async () => {
  const results = await assertUpgradeRefusalCases(refusalCases, async (item) => {
    const { tenantId, options } = await setupAnnualUpgradeAccount(openAccount, {
      seed: { remainingCredits: 100, ...item.seed },
      salesOpen: item.salesOpen,
    });
    return item.mode === "preview"
      ? previewAnnualUpgrade(options, tenantId, plusAnnual)
      : startAnnualUpgrade(options, tenantId, { requestKey: item.key, ...plusAnnual });
  });
  expect(results).toEqual(refusalCases.map((item) => ({ status: "refused", reason: item.reason })));
}, 30_000);

test("action-required annual upgrade stores payment link and keeps old plan until confirmed", async () => {
  const { tenantId, database, fake, options } = await setupAnnualUpgradeAccount(openAccount);
  const paymentLink = `${defaultProviders.dodo.checkoutOrigin}/confirm/3ds_annual_1`;
  fake.setChangeMode({ kind: "action_required", paymentId: "pay_3ds_ann_1", paymentLink });
  const result = await startAnnualUpgrade(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000406",
    ...plusAnnual,
  });
  await assertActionRequired(database, tenantId, {
    now: monthOneStart,
    result,
    paymentLink,
    paymentId: "pay_3ds_ann_1",
  });
  expect((await readSubState(database, tenantId, monthOneStart)).planKey).toBe("starter");
}, 30_000);
