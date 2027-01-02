import { expect, test } from "vitest";
import { priceChangeEmailKey, reconcilePriceChangeForTenant } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { makeSequenceIds } from "../plan-change-catalog.ts";
import {
  checkTime,
  makePriceCatalog,
  periodEnd,
  readQueuedEmails,
  reconcileAt,
  seedPriceSub,
  signupTime,
  startPriceChangeDodo,
} from "./price-changes-fixture.ts";

const openAccount = provisionedAccounts();
const starterMonthly = {
  planKey: "starter" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 300,
  usdCents: 1500,
  productId: "starter-1",
};

test("skips accounts with no subscription when reconciling price changes", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const fake = await startPriceChangeDodo();
  const result = await reconcilePriceChangeForTenant(
    {
      database,
      now: () => checkTime,
      catalog: () => Promise.resolve(makePriceCatalog()),
      selling: { dodo: fake.dodo },
    },
    tenantId,
  );
  expect(result).toEqual({ status: "skipped", reason: "no_subscription" });
  expect(fake.requests).toHaveLength(0);
}, 30_000);

test("returns unchanged when catalog matches current term", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  await seedPriceSub(database, tenantId, starterMonthly);
  const fake = await startPriceChangeDodo();
  const result = await reconcileAt({ database, dodo: fake.dodo, catalog: makePriceCatalog() }, tenantId);
  expect(result).toEqual({ status: "unchanged" });
  expect(fake.requests).toHaveLength(0);
  expect(await readQueuedEmails(database, tenantId)).toHaveLength(0);
}, 30_000);

test("plans a credits-only notice once without scheduling a Dodo change", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subscriptionId } = await seedPriceSub(database, tenantId, starterMonthly);
  const fake = await startPriceChangeDodo();
  const deps = { database, dodo: fake.dodo, catalog: makePriceCatalog({ starterCredits: 400 }) };
  expect(await reconcileAt(deps, tenantId)).toEqual({ status: "credits_notice_only", emailQueued: true });
  expect(await reconcileAt(deps, tenantId)).toEqual({ status: "credits_notice_only", emailQueued: false });
  expect(fake.scheduled.size).toBe(0);
  const expectedKey = priceChangeEmailKey({
    subscriptionId,
    renewalDate: periodEnd.toISOString(),
    usdCents: 1500,
    taxIncluded: false,
    monthlyCredits: 400,
  });
  expect((await readQueuedEmails(database, tenantId)).map((row) => row.message_key)).toEqual([expectedKey]);
}, 30_000);

test("plans rollback removal when published price reverts to baseline", async () => {
  const { tenantId, database } = await openAccount(signupTime);
  const { subDodoId } = await seedPriceSub(database, tenantId, starterMonthly);
  const fake = await startPriceChangeDodo();
  const newId = makeSequenceIds("0199f0e0-0000-7000-8000");
  const raised = makePriceCatalog({
    version: 6,
    starterMonthly: { usdCents: 1800, productId: "starter-1-v2" },
  });
  const reverted = makePriceCatalog({
    version: 7,
    starterMonthly: { usdCents: 1500, productId: "starter-1" },
  });
  expect(await reconcileAt({ database, dodo: fake.dodo, catalog: raised, newId }, tenantId)).toMatchObject({
    status: "scheduled",
    kind: "price_change",
    emailQueued: true,
  });
  const rolledBack = await reconcileAt(
    { database, dodo: fake.dodo, catalog: reverted, at: new Date("2027-01-19T09:00:00.000Z"), newId },
    tenantId,
  );
  expect(rolledBack).toEqual({ status: "removed_rollback" });
  expect(fake.scheduled.has(subDodoId)).toBe(false);
  expect(
    await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes")),
  ).toEqual([]);
}, 30_000);
