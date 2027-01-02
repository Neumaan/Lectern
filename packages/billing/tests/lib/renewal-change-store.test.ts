import { expect, test } from "vitest";
import { markPendingChangeDroppedOnFailure, readPendingChange, scheduleRenewalChange } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { seedBillingOrderRow } from "../billing-test-seed.ts";
import { changeTime, periodEnd, plusMonthly, setupRenewalAccount } from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();

test("readPendingChange returns undefined and drop returns false when nothing is scheduled", async () => {
  const { tenantId, database, subscriptionId } = await setupRenewalAccount(openAccount, plusMonthly);
  expect(await database.withTenant(tenantId, (tx) => readPendingChange(tx))).toBeUndefined();
  expect(
    await database.withTenant(tenantId, (tx) => markPendingChangeDroppedOnFailure(tx, subscriptionId, changeTime)),
  ).toBe(false);
}, 30_000);

test("readPendingChange hides internal IDs and markPendingChangeDroppedOnFailure transitions once", async () => {
  const { tenantId, database, subscriptionId, options } = await setupRenewalAccount(openAccount, plusMonthly);
  const requestKey = "0199f0c0-0000-7000-8000-000000000501";
  const scheduled = await scheduleRenewalChange(options, tenantId, {
    requestKey,
    planKey: "starter",
    intervalMonths: 1,
  });
  expect(scheduled.status).toBe("ok");
  const pending = await database.withTenant(tenantId, (tx) => readPendingChange(tx));
  expect(pending).toEqual({
    kind: "renewal",
    planKey: "starter",
    intervalMonths: 1,
    usdCents: 1500,
    taxIncluded: false,
    monthlyCredits: 300,
    effectiveAt: periodEnd.toISOString(),
    status: "pending",
    droppedOnFailure: false,
  });
  expect(JSON.stringify(pending)).not.toContain("starter-1");
  expect(JSON.stringify(pending)).not.toContain(requestKey);
  const droppedAt = new Date("2027-02-10T10:00:00.000Z");
  const drop = () =>
    database.withTenant(tenantId, (tx) => markPendingChangeDroppedOnFailure(tx, subscriptionId, droppedAt));
  expect([await drop(), await drop()]).toEqual([true, false]);
  expect(await database.withTenant(tenantId, (tx) => readPendingChange(tx))).toEqual({
    ...pending,
    status: "failed",
    droppedOnFailure: true,
  });
}, 30_000);

test("readPendingChange and markPendingChangeDroppedOnFailure ignore pending upgrade rows", async () => {
  const { tenantId, database, subscriptionId } = await setupRenewalAccount(openAccount, plusMonthly);
  const orderId = await database.withTenant(tenantId, (tx) =>
    seedBillingOrderRow(tx, {
      requestKey: "0199f0c0-0000-7000-8000-000000000777",
      kind: "upgrade",
      offerKey: "pro",
      intervalMonths: 1,
      usdCents: 5900,
      credits: 1800,
      productId: "pro-1",
      status: "open",
      createdAt: changeTime,
    }),
  );
  await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.pending_plan_changes (tenant_id, subscription_id, order_id, kind, target_plan_key,
          target_interval_months, target_usd_cents, target_tax_included, target_monthly_credits,
          target_dodo_product_id, target_settings_version, effective_at, status, created_at, updated_at)
        VALUES (app.current_tenant_id(), $1, $2, 'upgrade', 'pro', 1, 5900, false, 1800, 'pro-1', 4, $3, 'pending', $4, $4)`,
      [subscriptionId, orderId, periodEnd, changeTime],
    ),
  );
  expect(
    await database.withTenant(tenantId, (tx) => markPendingChangeDroppedOnFailure(tx, subscriptionId, changeTime)),
  ).toBe(false);
  expect(await database.withTenant(tenantId, (tx) => readPendingChange(tx))).toBeUndefined();
}, 30_000);
