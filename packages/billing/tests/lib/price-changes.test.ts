import { expect, test } from "vitest";
import { priceChangeEmailKey, readSubscriptionState } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { readSingleTerm } from "../plan-change-assertions.ts";
import { makeSequenceIds } from "../plan-change-catalog.ts";
import {
  annualPeriodEnd,
  checkTime,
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

async function assertPriceIncreaseEmail(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof openAccount>>["tenantId"],
  subscriptionId: string,
) {
  const renewalDate = periodEnd.toISOString();
  expect(await readQueuedEmails(database, tenantId)).toEqual([
    {
      message_key: priceChangeEmailKey({
        subscriptionId,
        renewalDate,
        usdCents: 3500,
        taxIncluded: false,
        monthlyCredits: 900,
      }),
      notice: "termsChanging",
      values: {
        subscriptionId,
        planKey: "plus",
        intervalMonths: 1,
        renewalDate,
        oldUsdCents: 2900,
        oldTaxIncluded: false,
        oldMonthlyCredits: 750,
        newUsdCents: 3500,
        newTaxIncluded: false,
        newMonthlyCredits: 900,
      },
    },
  ]);
}

test("price increase schedules Dodo change for next renewal, leaves current term unchanged, and queues one email", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subscriptionId, subDodoId } = await seedPriceSub(database, tenantId, plusMonthly);
  const fake = await startPriceChangeDodo();
  const catalog = makePriceCatalog({
    version: 5,
    plusMonthly: { usdCents: 3500, taxIncluded: false, productId: "plus-1-v2" },
    plusCredits: 900,
  });
  const deps = { database, dodo: fake.dodo, catalog, newId: makeSequenceIds("0199f0d0-0000-7000-8000") };
  expect(await reconcileAt(deps, tenantId)).toEqual({
    status: "scheduled",
    kind: "price_change",
    emailQueued: true,
  });
  expect(fake.scheduled.get(subDodoId)).toEqual({
    productId: "plus-1-v2",
    prorationBillingMode: "full_immediately",
    effectiveAt: periodEnd.toISOString(),
    idempotencyKey: `price-change-${subscriptionId}-0199f0d0-0000-7000-8000-000000000001`,
  });
  expect(await readSingleTerm(database, tenantId)).toEqual({ plan_key: "plus", usd_cents: 2900, credits: 750 });
  await assertPriceIncreaseEmail(database, tenantId, subscriptionId);
  const requestCountBefore = fake.requests.length;
  expect(await reconcileAt(deps, tenantId)).toEqual({ status: "unchanged" });
  expect(fake.requests.length).toBe(requestCountBefore);
  expect(await readQueuedEmails(database, tenantId)).toHaveLength(1);
}, 30_000);

test("credits-only change skips Dodo change call and still queues one email", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subscriptionId } = await seedPriceSub(database, tenantId, plusMonthly);
  const fake = await startPriceChangeDodo();
  const deps = { database, dodo: fake.dodo, catalog: makePriceCatalog({ plusCredits: 600 }) };
  expect(await reconcileAt(deps, tenantId)).toEqual({ status: "credits_notice_only", emailQueued: true });
  expect(fake.requests).toHaveLength(0);
  expect(fake.scheduled.size).toBe(0);
  expect(
    await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes")),
  ).toHaveLength(0);
  const emails = await readQueuedEmails(database, tenantId);
  expect(emails).toHaveLength(1);
  expect(emails[0]?.values).toEqual({
    subscriptionId,
    planKey: "plus",
    intervalMonths: 1,
    renewalDate: periodEnd.toISOString(),
    oldUsdCents: 2900,
    oldTaxIncluded: false,
    oldMonthlyCredits: 750,
    newUsdCents: 2900,
    newTaxIncluded: false,
    newMonthlyCredits: 600,
  });
  expect(await reconcileAt(deps, tenantId)).toEqual({ status: "credits_notice_only", emailQueued: false });
  expect(fake.requests).toHaveLength(0);
  expect(await readQueuedEmails(database, tenantId)).toHaveLength(1);
}, 30_000);

test("annual subscriber keeps current term and schedules new price at annual renewal date", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subDodoId } = await seedPriceSub(database, tenantId, {
    planKey: "plus",
    intervalMonths: 12,
    monthlyCredits: 750,
    usdCents: 28800,
    productId: "plus-12",
  });
  const fake = await startPriceChangeDodo();
  const catalog = makePriceCatalog({
    plusAnnual: { usdCents: 32000, taxIncluded: false, productId: "plus-12-v2" },
  });
  const result = await reconcileAt({ database, dodo: fake.dodo, catalog }, tenantId);
  expect(result).toEqual({ status: "scheduled", kind: "price_change", emailQueued: true });
  expect(fake.scheduled.get(subDodoId)?.productId).toBe("plus-12-v2");
  expect(fake.scheduled.get(subDodoId)?.effectiveAt).toBe(annualPeriodEnd.toISOString());
  const sub = await database.withTenant(tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: checkTime }),
  );
  expect([sub.planKey, sub.intervalMonths, sub.monthlyCredits]).toEqual(["plus", 12, 750]);
  const [term] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT usd_cents::int AS usd_cents, ends_at FROM app.subscription_terms"),
  );
  expect(term).toEqual({ usd_cents: 28800, ends_at: annualPeriodEnd });
}, 30_000);

test("rollback to original price removes the scheduled Dodo change and pending_plan_changes row", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subDodoId } = await seedPriceSub(database, tenantId, plusMonthly);
  const fake = await startPriceChangeDodo();
  const newId = makeSequenceIds("0199f0d0-0000-7000-8000");
  const increaseCatalog = makePriceCatalog({
    version: 5,
    plusMonthly: { usdCents: 3500, productId: "plus-1-v2" },
  });
  expect(await reconcileAt({ database, dodo: fake.dodo, catalog: increaseCatalog, newId }, tenantId)).toEqual({
    status: "scheduled",
    kind: "price_change",
    emailQueued: true,
  });
  expect(fake.scheduled.has(subDodoId)).toBe(true);
  const rollbackCatalog = makePriceCatalog({ version: 6, plusMonthly: { usdCents: 2900, productId: "plus-1" } });
  expect(
    await reconcileAt(
      { database, dodo: fake.dodo, catalog: rollbackCatalog, at: new Date("2027-01-19T09:00:00.000Z"), newId },
      tenantId,
    ),
  ).toEqual({ status: "removed_rollback" });
  expect(fake.scheduled.has(subDodoId)).toBe(false);
  expect(
    await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes")),
  ).toHaveLength(0);
  expect(await readQueuedEmails(database, tenantId)).toHaveLength(1);
}, 30_000);
