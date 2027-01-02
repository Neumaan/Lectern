import { expect, test } from "vitest";
import { priceChangeEmailKey } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { insertPendingChangeRow, recordRecoveryTerm } from "../plan-change-fixture.ts";
import {
  checkTime,
  followingPeriodEnd,
  makePriceCatalog,
  periodEnd,
  plusMonthly,
  readQueuedEmails,
  reconcileAt,
  seedPriceSub,
  signupTime,
  startPriceChangeDodo,
} from "./price-changes-fixture.ts";

const openAccount = provisionedAccounts();

type PriceAcc = Awaited<ReturnType<typeof openAccount>>;

async function seedPendingDowngrade(
  database: PriceAcc["database"],
  tenantId: PriceAcc["tenantId"],
  subscriptionId: string,
) {
  await insertPendingChangeRow(database, tenantId, {
    subscriptionId,
    kind: "renewal",
    planKey: "starter",
    intervalMonths: 1,
    usdCents: 1500,
    monthlyCredits: 300,
    productId: "starter-1",
    settingsVersion: 4,
    effectiveAt: periodEnd,
    status: "pending",
    requestKey: "0199f0d0-0000-7000-8000-000000000100",
    at: checkTime,
  });
}

async function assertPendingDowngradeState(
  database: PriceAcc["database"],
  tenantId: PriceAcc["tenantId"],
  subscriptionId: string,
) {
  const [pending] = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT kind, target_plan_key, target_usd_cents::int AS usd_cents, target_monthly_credits::int AS credits, target_dodo_product_id AS product_id FROM app.pending_plan_changes`,
    ),
  );
  expect(pending).toEqual({
    kind: "renewal",
    target_plan_key: "starter",
    usd_cents: 1900,
    credits: 350,
    product_id: "starter-1-v2",
  });
  const emails = await readQueuedEmails(database, tenantId);
  expect(emails).toHaveLength(1);
  expect(emails[0]?.values).toEqual({
    subscriptionId,
    planKey: "starter",
    intervalMonths: 1,
    renewalDate: periodEnd.toISOString(),
    oldUsdCents: 1500,
    oldTaxIncluded: false,
    oldMonthlyCredits: 300,
    newUsdCents: 1900,
    newTaxIncluded: false,
    newMonthlyCredits: 350,
  });
}

test("pending customer downgrade uses its target plan's newest published price", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subscriptionId, subDodoId } = await seedPriceSub(database, tenantId, plusMonthly);
  await seedPendingDowngrade(database, tenantId, subscriptionId);
  const fake = await startPriceChangeDodo();
  const catalog = makePriceCatalog({
    version: 7,
    plusMonthly: { usdCents: 3900, productId: "plus-1-v3" },
    starterMonthly: { usdCents: 1900, taxIncluded: false, productId: "starter-1-v2" },
    starterCredits: 350,
  });
  expect(await reconcileAt({ database, dodo: fake.dodo, catalog }, tenantId)).toEqual({
    status: "scheduled",
    kind: "renewal",
    emailQueued: true,
  });
  expect(fake.scheduled.get(subDodoId)?.productId).toBe("starter-1-v2");
  expect(fake.scheduled.get(subDodoId)?.effectiveAt).toBe(periodEnd.toISOString());
  await assertPendingDowngradeState(database, tenantId, subscriptionId);
  expect(await reconcileAt({ database, dodo: fake.dodo, catalog }, tenantId)).toEqual({ status: "unchanged" });
}, 30_000);

test("hiding a plan or replacing dodo_product_id at same price and credits changes nobody and sends no email", async () => {
  const fake = await startPriceChangeDodo();
  const hiddenSub = await openAccount(signupTime);
  await seedPriceSub(hiddenSub.database, hiddenSub.tenantId, plusMonthly);
  const hiddenCatalog = makePriceCatalog({
    plusVisible: false,
    plusMonthly: { usdCents: 2900, taxIncluded: false, productId: "plus-1-replacement" },
  });
  expect(
    await reconcileAt(
      { database: hiddenSub.database, dodo: fake.dodo, catalog: hiddenCatalog },
      hiddenSub.tenantId,
    ),
  ).toEqual({ status: "unchanged" });
  expect(fake.requests).toHaveLength(0);
  expect(await readQueuedEmails(hiddenSub.database, hiddenSub.tenantId)).toHaveLength(0);
  const legacySub = await openAccount(signupTime);
  const { subDodoId } = await seedPriceSub(legacySub.database, legacySub.tenantId, {
    planKey: "hidden",
    intervalMonths: 1,
    monthlyCredits: 100,
    usdCents: 900,
    productId: "hidden-1",
  });
  const legacyCatalog = makePriceCatalog({ hiddenMonthly: { usdCents: 1200, productId: "hidden-1-v2" } });
  expect(
    await reconcileAt(
      { database: legacySub.database, dodo: fake.dodo, catalog: legacyCatalog },
      legacySub.tenantId,
    ),
  ).toEqual({ status: "scheduled", kind: "price_change", emailQueued: true });
  expect(fake.scheduled.get(subDodoId)?.productId).toBe("hidden-1-v2");
}, 30_000);

test("ending and grace subscriptions are skipped, and grace retries once payment recovers", async () => {
  const fake = await startPriceChangeDodo();
  const catalog = makePriceCatalog({ plusMonthly: { usdCents: 3500, productId: "plus-1-v2" } });
  const ending = await openAccount(signupTime);
  await seedPriceSub(ending.database, ending.tenantId, { ...plusMonthly, cancelAtPeriodEnd: true });
  expect(await reconcileAt({ database: ending.database, dodo: fake.dodo, catalog }, ending.tenantId)).toEqual({
    status: "skipped",
    reason: "ending",
  });
  const grace = await openAccount(signupTime);
  const { subscriptionId, subDodoId, orderId } = await seedPriceSub(grace.database, grace.tenantId, {
    ...plusMonthly,
    periodEnd: new Date("2027-01-17T09:00:00.000Z"),
    dodoStatus: "on_hold",
    renewalFailed: true,
  });
  expect(await reconcileAt({ database: grace.database, dodo: fake.dodo, catalog }, grace.tenantId)).toEqual({
    status: "skipped",
    reason: "in_grace",
  });
  expect(fake.requests).toHaveLength(0);
  const recoveredAt = new Date("2027-01-19T09:00:00.000Z");
  await recordRecoveryTerm(grace.database, grace.tenantId, {
    orderId,
    subscriptionId,
    subDodoId,
    chargedAt: recoveredAt,
    startsAt: new Date("2027-01-17T09:00:00.000Z"),
    endsAt: followingPeriodEnd,
    markActive: true,
  });
  expect(
    await reconcileAt({ database: grace.database, dodo: fake.dodo, catalog, at: recoveredAt }, grace.tenantId),
  ).toEqual({ status: "scheduled", kind: "price_change", emailQueued: true });
  expect(fake.scheduled.get(subDodoId)?.effectiveAt).toBe(followingPeriodEnd.toISOString());
}, 30_000);

async function seedFailedPriceAndRecover(database: PriceAcc["database"], tenantId: PriceAcc["tenantId"]) {
  const { subscriptionId, subDodoId, orderId } = await seedPriceSub(database, tenantId, plusMonthly);
  await insertPendingChangeRow(database, tenantId, {
    subscriptionId,
    kind: "price_change",
    planKey: "plus",
    intervalMonths: 1,
    usdCents: 3500,
    monthlyCredits: 750,
    productId: "plus-1-v2",
    settingsVersion: 5,
    effectiveAt: periodEnd,
    status: "failed",
    requestKey: "0199f0d0-0000-7000-8000-000000000200",
    at: checkTime,
  });
  await recordRecoveryTerm(database, tenantId, {
    orderId,
    subscriptionId,
    subDodoId,
    chargedAt: new Date("2027-02-12T09:00:00.000Z"),
    startsAt: periodEnd,
    endsAt: followingPeriodEnd,
  });
  return { subscriptionId, subDodoId };
}

test("dropped price change after failed renewal payment is rescheduled for the following renewal", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subscriptionId, subDodoId } = await seedFailedPriceAndRecover(database, tenantId);
  const fake = await startPriceChangeDodo();
  const reschedTime = new Date("2027-02-12T10:00:00.000Z");
  const catalog = makePriceCatalog({ plusMonthly: { usdCents: 3500, productId: "plus-1-v2" } });
  expect(await reconcileAt({ database, dodo: fake.dodo, catalog, at: reschedTime }, tenantId)).toEqual({
    status: "rescheduled",
    kind: "price_change",
    emailQueued: true,
  });
  expect(fake.scheduled.get(subDodoId)?.productId).toBe("plus-1-v2");
  expect(fake.scheduled.get(subDodoId)?.effectiveAt).toBe(followingPeriodEnd.toISOString());
  const [pending] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT kind, status, effective_at FROM app.pending_plan_changes"),
  );
  expect(pending).toEqual({ kind: "price_change", status: "pending", effective_at: followingPeriodEnd });
  const emails = await readQueuedEmails(database, tenantId);
  expect(emails).toHaveLength(1);
  expect(emails[0]?.message_key).toBe(
    priceChangeEmailKey({
      subscriptionId,
      renewalDate: followingPeriodEnd.toISOString(),
      usdCents: 3500,
      taxIncluded: false,
      monthlyCredits: 750,
    }),
  );
}, 30_000);
