import { ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { classifyPlanChange, scheduleRenewalChange, startMonthlyUpgrade } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog } from "../plan-change-catalog.ts";
import { setupRenewalAccount } from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
const now = new Date("2027-01-20T09:00:00.000Z");

test("classifyPlanChange handles multi-month non-annual intervals and equal-credit swaps", () => {
  expect([
    classifyPlanChange(
      { planKey: "starter", intervalMonths: 1, monthlyCredits: 300 },
      { planKey: "starter", intervalMonths: 3, monthlyCredits: 300 },
    ),
    classifyPlanChange(
      { planKey: "starter", intervalMonths: 3, monthlyCredits: 300 },
      { planKey: "plus", intervalMonths: 12, monthlyCredits: 750 },
    ),
    classifyPlanChange(
      { planKey: "plus", intervalMonths: 3, monthlyCredits: 750 },
      { planKey: "plus", intervalMonths: 1, monthlyCredits: 750 },
    ),
    classifyPlanChange(
      { planKey: "starter", intervalMonths: 6, monthlyCredits: 300 },
      { planKey: "plus", intervalMonths: 6, monthlyCredits: 750 },
    ),
    classifyPlanChange(
      { planKey: "starter", intervalMonths: 6, monthlyCredits: 300 },
      { planKey: "legacy", intervalMonths: 6, monthlyCredits: 300 },
    ),
    classifyPlanChange(
      { planKey: "plus", intervalMonths: 6, monthlyCredits: 750 },
      { planKey: "plus", intervalMonths: 6, monthlyCredits: 750 },
    ),
  ]).toEqual(["upgrade_monthly", "upgrade_annual", "renewal", "upgrade_annual", "renewal", "same"]);
});

test("startMonthlyUpgrade rejects non-UUID requestKey before calling Dodo", async () => {
  const { tenantId, database } = await openAccount(now);
  const fake = await startPlanChangeDodo();
  const options = {
    database,
    now: () => now,
    catalog: () => Promise.resolve(makePlanChangeCatalog({ version: 3, includeHidden: false })),
    selling: { dodo: fake.dodo },
  };
  await expect(
    startMonthlyUpgrade(options, tenantId, {
      requestKey: "not-a-valid-uuid",
      planKey: "plus",
      intervalMonths: 1,
    }),
  ).rejects.toMatchObject({ name: ValidationFailure.name, code: "VALIDATION_ERROR", fields: ["requestKey"] });
  expect(fake.requests).toEqual([]);
}, 30_000);

test("scheduleRenewalChange rejects non-UUID requestKey before calling Dodo or writing pending rows", async () => {
  const { tenantId, database, fake, options } = await setupRenewalAccount(openAccount);
  await expect(
    scheduleRenewalChange(options, tenantId, {
      requestKey: "not-a-uuid",
      planKey: "starter",
      intervalMonths: 1,
    }),
  ).rejects.toMatchObject({ name: ValidationFailure.name, code: "VALIDATION_ERROR", fields: ["requestKey"] });
  expect(fake.requests).toEqual([]);
  const rows = await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes"));
  expect(rows).toEqual([]);
}, 30_000);
