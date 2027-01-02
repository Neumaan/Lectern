import { defaultProviders } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { startMonthlyUpgrade } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { assertActionRequired } from "../plan-change-assertions.ts";
import {
  changeTime,
  periodEnd,
  renewalTestCatalog,
  seedRenewalSub,
  setupRenewalAccount,
  signupTime,
} from "./renewal-changes-fixture.ts";

const plusRenewalEnd = new Date("2027-02-20T09:00:00.000Z");
const openAccount = provisionedAccounts();
const plusMonthly = { planKey: "plus", intervalMonths: 1 } as const;
const starterSub = {
  usdCents: 1500,
  productId: "starter-1",
  planKey: "starter" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 300,
};

async function openPaidUpgradeFixture() {
  const { tenantId, database } = await openAccount(signupTime);
  const { subDodoId } = await seedRenewalSub(database, tenantId, starterSub);
  const fake = await startPlanChangeDodo({
    initialSub: {
      subscriptionId: subDodoId,
      productId: "starter-1",
      previousBillingDate: signupTime,
      nextBillingDate: periodEnd,
    },
    defaultChangeMode: {
      kind: "succeed",
      paymentId: "pay_store_ok_1",
      totalCents: 3190,
      taxCents: 290,
      renewalDate: plusRenewalEnd.toISOString(),
      chargedAt: changeTime,
    },
  });
  const options = {
    database,
    now: () => changeTime,
    catalog: () => Promise.resolve(renewalTestCatalog()),
    selling: { dodo: fake.dodo },
  };
  return { tenantId, database, fake, options };
}

test("startMonthlyUpgrade persists paid order, clears pending row, and replays idempotently", async () => {
  const { tenantId, database, fake, options } = await openPaidUpgradeFixture();
  const requestKey = "0199f0c0-0000-7000-8000-000000000801";
  const first = await startMonthlyUpgrade(options, tenantId, { requestKey, ...plusMonthly });
  expect(first).toEqual({
    status: "ok",
    newRenewalDate: plusRenewalEnd.toISOString(),
    addedCredits: 750,
    totalCreditsAfter: 1050,
  });
  const orders = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT kind, offer_key, status FROM app.billing_orders WHERE request_key = $1", [requestKey]),
  );
  expect(orders).toEqual([{ kind: "upgrade", offer_key: "plus", status: "paid" }]);
  const pending = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT id FROM app.pending_plan_changes"),
  );
  expect(pending).toEqual([]);
  expect(await startMonthlyUpgrade(options, tenantId, { requestKey, ...plusMonthly })).toEqual(first);
  expect(fake.requests.filter((r) => r.method === "POST" && r.path.endsWith("/change-plan")).length).toBe(1);
  await expect(
    startMonthlyUpgrade(options, tenantId, { requestKey, planKey: "pro", intervalMonths: 1 }),
  ).rejects.toMatchObject({ name: ValidationFailure.name, code: "VALIDATION_ERROR", fields: ["requestKey"] });
}, 30_000);

test("startMonthlyUpgrade persists action_required pending row and replays stored link without re-calling Dodo", async () => {
  const ctx = await setupRenewalAccount(openAccount, starterSub);
  const paymentLink = `${defaultProviders.dodo.checkoutOrigin}/pay/chg_store_1`;
  ctx.fake.setChangeMode({ kind: "action_required", paymentId: "pay_store_3ds_1", paymentLink });
  const requestKey = "0199f0c0-0000-7000-8000-000000000802";
  const first = await startMonthlyUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusMonthly });
  await assertActionRequired(ctx.database, ctx.tenantId, {
    now: changeTime,
    result: first,
    paymentLink,
    paymentId: "pay_store_3ds_1",
  });
  const replay = await startMonthlyUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusMonthly });
  expect(replay).toEqual({ status: "action_required", url: paymentLink });
  const postCount = ctx.fake.requests.filter((r) => r.method === "POST" && r.path.endsWith("/change-plan")).length;
  expect(postCount).toBe(1);
}, 30_000);
