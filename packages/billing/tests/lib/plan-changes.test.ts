import { defaultProviders } from "@acme/config";
import { expect, test } from "vitest";
import { classifyPlanChange, previewMonthlyUpgrade, readWallet, startMonthlyUpgrade } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog } from "../plan-change-catalog.ts";
import { assertActionRequired, assertFailedUpgrade } from "../plan-change-assertions.ts";
import {
  assertUpgradeRefusalCases,
  insertPendingChangeRow,
  seedPlanSubscription,
} from "../plan-change-fixture.ts";

const signupTime = new Date("2027-01-10T09:00:00.000Z");
const upgradeTime = new Date("2027-01-20T09:00:00.000Z");
const starterPeriodEnd = new Date("2027-02-10T09:00:00.000Z");
const plusRenewalEnd = new Date("2027-02-20T09:00:00.000Z");
const openAccount = provisionedAccounts();
const plusMonthly = { planKey: "plus", intervalMonths: 1 } as const;
const testCatalog = (newSalesAllowed = true) =>
  makePlanChangeCatalog({ version: 3, newSalesAllowed, includeHidden: false });

type MonthlySeedOverrides = {
  remainingCredits?: number;
  cancelAtPeriodEnd?: boolean;
  periodEnd?: Date;
  dodoStatus?: string;
  renewalFailed?: boolean;
};

const startMonthlyDodo = (subscriptionId: string) =>
  startPlanChangeDodo({
    initialSub: {
      subscriptionId,
      productId: "starter-1",
      previousBillingDate: signupTime,
      nextBillingDate: starterPeriodEnd,
    },
    defaultPreview: {
      total_amount: 3190,
      tax: 290,
      currency: "USD",
      next_billing_date: plusRenewalEnd.toISOString(),
    },
    defaultChangeMode: {
      kind: "succeed",
      paymentId: "pay_upgrade_1",
      totalCents: 3190,
      taxCents: 290,
      renewalDate: plusRenewalEnd.toISOString(),
      chargedAt: upgradeTime,
    },
  });

async function setupMonthlyUpgrade(input: { seed?: MonthlySeedOverrides; salesOpen?: boolean } = {}) {
  const { tenantId, database } = await openAccount(signupTime);
  const seeded = await seedPlanSubscription(database, tenantId, {
    signupTime,
    periodEnd: input.seed?.periodEnd ?? starterPeriodEnd,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    usdCents: 1500,
    productId: "starter-1",
    settingsVersion: 3,
    remainingCredits: 200,
    ...input.seed,
  });
  const fake = await startMonthlyDodo(seeded.subDodoId);
  const options = {
    database,
    now: () => upgradeTime,
    catalog: () => Promise.resolve(testCatalog(input.salesOpen ?? true)),
    selling: { dodo: fake.dodo },
  };
  return { tenantId, database, ...seeded, fake, options };
}

test("classifyPlanChange classifies every combination per the Phase 7 rule", () => {
  const starterMonthly = { planKey: "starter", intervalMonths: 1, monthlyCredits: 300 };
  const plus = { planKey: "plus", intervalMonths: 1, monthlyCredits: 750 };
  const starterAnnual = { planKey: "starter", intervalMonths: 12, monthlyCredits: 300 };
  const plusAnnual = { planKey: "plus", intervalMonths: 12, monthlyCredits: 750 };
  const altMonthly = { planKey: "alt", intervalMonths: 1, monthlyCredits: 300 };
  const altAnnual = { planKey: "alt", intervalMonths: 12, monthlyCredits: 300 };
  expect([
    classifyPlanChange(starterMonthly, plus),
    classifyPlanChange(starterMonthly, starterAnnual),
    classifyPlanChange(starterMonthly, plusAnnual),
    classifyPlanChange(starterAnnual, plusAnnual),
    classifyPlanChange(plus, starterMonthly),
    classifyPlanChange(plusAnnual, plus),
    classifyPlanChange(starterAnnual, plus),
    classifyPlanChange(altMonthly, starterAnnual),
    classifyPlanChange(starterMonthly, altAnnual),
    classifyPlanChange(starterMonthly, starterMonthly),
    classifyPlanChange(starterAnnual, starterAnnual),
  ]).toEqual([
    "upgrade_monthly",
    "upgrade_monthly",
    "upgrade_monthly",
    "upgrade_annual",
    "renewal",
    "renewal",
    "renewal",
    "renewal",
    "renewal",
    "same",
    "same",
  ]);
});

test("preview shows charge with tax, kept credits, added credits, renewal date and no product IDs", async () => {
  const { tenantId, options } = await setupMonthlyUpgrade();
  const preview = await previewMonthlyUpgrade(options, tenantId, plusMonthly);
  expect(preview).toEqual({
    status: "ok",
    chargeCents: 2900,
    taxCents: 290,
    totalCents: 3190,
    currency: "USD",
    taxIncluded: false,
    keptCredits: 200,
    addedCredits: 750,
    totalCreditsAfter: 950,
    newRenewalDate: plusRenewalEnd.toISOString(),
  });
  for (const s of ["plus-1", "starter-1", "productId"]) expect(JSON.stringify(preview)).not.toContain(s);
}, 30_000);

async function assertMonthlyUpgradeWallets(
  ctx: Awaited<ReturnType<typeof setupMonthlyUpgrade>>,
  requestKey: string,
  expectedResult: unknown,
) {
  const wallet = await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, upgradeTime));
  expect(wallet.available).toBe(950);
  expect(
    wallet.batches.map((b) => ({
      source: b.source,
      remaining: b.remaining,
      expiresAt: b.expiresAt.toISOString(),
    })),
  ).toEqual([
    { source: "plan", remaining: 200, expiresAt: starterPeriodEnd.toISOString() },
    { source: "upgrade", remaining: 750, expiresAt: plusRenewalEnd.toISOString() },
  ]);
  expect(await startMonthlyUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusMonthly })).toEqual(
    expectedResult,
  );
  const grants = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"),
  );
  expect(grants[0]?.["n"]).toBe(2);
  const afterExpiry = new Date("2027-02-11T09:00:00.000Z");
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, afterExpiry))).available).toBe(750);
}

test("200 Starter credits left plus an upgrade to Plus gives 950, keeping Starter expiry and granting once", async () => {
  const ctx = await setupMonthlyUpgrade();
  const requestKey = "0199f0c0-0000-7000-8000-000000000301";
  const result = await startMonthlyUpgrade(ctx.options, ctx.tenantId, { requestKey, ...plusMonthly });
  expect(result).toEqual({
    status: "ok",
    newRenewalDate: plusRenewalEnd.toISOString(),
    addedCredits: 750,
    totalCreditsAfter: 950,
  });
  const changeCall = ctx.fake.requests.find((req) => req.path.endsWith("/change-plan"));
  expect(changeCall?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/u);
  expect(JSON.parse(changeCall?.body ?? "{}")).toEqual({
    product_id: "plus-1",
    quantity: 1,
    proration_billing_mode: "full_immediately",
    on_payment_failure: "prevent_change",
  });
  await assertMonthlyUpgradeWallets(ctx, requestKey, result);
}, 30_000);

test("failed payment keeps old plan, terms and credits and cancels the pending change on Dodo", async () => {
  const { tenantId, database, subDodoId, fake, options } = await setupMonthlyUpgrade();
  fake.setChangeMode({ kind: "fail_http", status: 402 });
  const result = await startMonthlyUpgrade(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000302",
    ...plusMonthly,
  });
  const sub = await assertFailedUpgrade(database, tenantId, {
    subDodoId,
    requests: fake.requests,
    now: upgradeTime,
    result,
  });
  expect([sub.planKey, sub.monthlyCredits]).toEqual(["starter", 300]);
}, 30_000);

test("action-required upgrade returns validated Dodo payment link and keeps old plan until confirmed", async () => {
  const { tenantId, database, fake, options } = await setupMonthlyUpgrade();
  const paymentLink = `${defaultProviders.dodo.checkoutOrigin}/confirm/3ds_upgrade_1`;
  fake.setChangeMode({ kind: "action_required", paymentId: "pay_3ds_1", paymentLink });
  const result = await startMonthlyUpgrade(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000303",
    ...plusMonthly,
  });
  expect(result).toEqual({ status: "action_required", url: paymentLink });
  await assertActionRequired(database, tenantId, {
    now: upgradeTime,
    result,
    paymentLink,
    paymentId: "pay_3ds_1",
    expectedCredits: 200,
  });
}, 30_000);

const monthlyRefusalCases: readonly {
  seed: MonthlySeedOverrides;
  salesOpen: boolean;
  mode: "preview" | "start";
  key: string;
  reason: string;
}[] = [
  {
    seed: { periodEnd: new Date("2027-01-19T09:00:00.000Z"), dodoStatus: "on_hold", renewalFailed: true },
    salesOpen: true,
    mode: "preview",
    key: "0199f0c0-0000-7000-8000-000000000300",
    reason: "in_grace",
  },
  {
    seed: { cancelAtPeriodEnd: true },
    salesOpen: true,
    mode: "start",
    key: "0199f0c0-0000-7000-8000-000000000304",
    reason: "cancellation_set",
  },
  {
    seed: {},
    salesOpen: false,
    mode: "start",
    key: "0199f0c0-0000-7000-8000-000000000305",
    reason: "sales_closed",
  },
];

test("owner in grace, with cancellation set, or while sales are closed is refused", async () => {
  const results = await assertUpgradeRefusalCases(monthlyRefusalCases, async (item) => {
    const { tenantId, options } = await setupMonthlyUpgrade({
      seed: { remainingCredits: 100, ...item.seed },
      salesOpen: item.salesOpen,
    });
    return item.mode === "preview"
      ? previewMonthlyUpgrade(options, tenantId, plusMonthly)
      : startMonthlyUpgrade(options, tenantId, { requestKey: item.key, ...plusMonthly });
  });
  expect(results).toEqual(monthlyRefusalCases.map((item) => ({ status: "refused", reason: item.reason })));
}, 30_000);

test("upgrade replaces any existing pending change on the subscription", async () => {
  const { tenantId, database, subscriptionId, fake, options } = await setupMonthlyUpgrade();
  await insertPendingChangeRow(database, tenantId, {
    subscriptionId,
    kind: "price_change",
    planKey: "starter",
    intervalMonths: 1,
    usdCents: 1700,
    monthlyCredits: 300,
    productId: "starter-1-v2",
    settingsVersion: 2,
    effectiveAt: starterPeriodEnd,
    status: "pending",
    at: signupTime,
  });
  const paymentLink = `${defaultProviders.dodo.checkoutOrigin}/confirm/3ds_replace_1`;
  fake.setChangeMode({ kind: "action_required", paymentId: "pay_replace_1", paymentLink });
  const result = await startMonthlyUpgrade(options, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000306",
    planKey: "pro",
    intervalMonths: 1,
  });
  expect(result).toEqual({ status: "action_required", url: paymentLink });
  const rows = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT kind, target_plan_key, status, action_url FROM app.pending_plan_changes"),
  );
  expect(rows).toEqual([
    { kind: "upgrade", target_plan_key: "pro", status: "requires_action", action_url: paymentLink },
  ]);
}, 30_000);
