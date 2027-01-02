import type { TenantTransaction } from "@acme/db";
import { expect, test } from "vitest";
import { hasEarlierValidTerm, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { readSubState } from "../plan-change-assertions.ts";
import {
  applyWithStatus,
  feb10,
  jan10,
  jan20,
  listEntries,
  listUnbalanced,
  refundUpgradeAndAssert,
  seedGrantedPack,
  seedStarterAndUpgrade,
} from "./reversals-fixture.ts";

const openAccount = provisionedAccounts();

async function checkWonBeforeOpen() {
  const { tenantId, database } = await openAccount(jan10);
  const payId = `pay_${tenantId.slice(-6)}_wbo`;
  await seedGrantedPack(database, tenantId, { paymentId: payId, disputeStatus: "dispute_won" });
  const reversal = {
    paymentId: payId,
    orderKind: "pack" as const,
    refunds: [],
    disputes: [{ dispute_status: "dispute_won" }],
  };
  const first = await applyWithStatus(database, tenantId, { now: jan20, reversal });
  const second = await applyWithStatus(database, tenantId, { now: jan20, reversal });
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, fn);
  const wallet = await inTenant((tx) => readWallet(tx, jan20));
  expect(wallet.available).toBe(100);
  expect(wallet.batches.every((b) => !b.frozen)).toBe(true);
  expect(await listEntries(inTenant)).toEqual([`grant 100 ${payId}`]);
  return [first.action, second.action];
}

async function checkOpenLostStaleOpen() {
  const { tenantId, database } = await openAccount(jan10);
  const payId = `pay_${tenantId.slice(-6)}_olo`;
  await seedGrantedPack(database, tenantId, { paymentId: payId });
  const openRev = {
    paymentId: payId,
    orderKind: "pack" as const,
    refunds: [],
    disputes: [{ dispute_status: "dispute_opened" }],
  };
  const lostRev = {
    paymentId: payId,
    orderKind: "pack" as const,
    refunds: [],
    disputes: [{ dispute_status: "dispute_lost" }],
  };
  expect((await applyWithStatus(database, tenantId, { now: jan20, reversal: openRev })).action).toBe("frozen");
  expect(
    (
      await applyWithStatus(database, tenantId, {
        now: jan20,
        statuses: { disputeStatus: "dispute_lost" },
        reversal: lostRev,
      })
    ).action,
  ).toBe("reversed");
  expect((await applyWithStatus(database, tenantId, { now: jan20, reversal: openRev })).action).toBe("reversed");
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, fn);
  expect((await inTenant((tx) => readWallet(tx, jan20))).available).toBe(0);
  expect(await listEntries(inTenant)).toEqual([`grant 100 ${payId}`, `reversal -100 ${payId}`]);
  const [grantRow] = await inTenant((tx) =>
    tx.execute(
      "SELECT reversed_at FROM app.credit_grants WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1",
      [payId],
    ),
  );
  expect(grantRow?.["reversed_at"]).toEqual(jan20);
  expect(await listUnbalanced(inTenant)).toEqual([]);
}

test("repeated and reordered events converge to the exact same balance, grant flags, and ledger entries", async () => {
  expect(await checkWonBeforeOpen()).toEqual(["unfrozen", "unfrozen"]);
  await checkOpenLostStaleOpen();
}, 30_000);

test("refunding an upgrade whose earlier term was truncated keeps earlier paid access active until its original end", async () => {
  const { tenantId, database } = await openAccount(jan10);
  const starterPayId = `pay_${tenantId.slice(-6)}_trunc_s`;
  const upgradePayId = `pay_${tenantId.slice(-6)}_trunc_u`;
  const subDodoId = `sub_${tenantId.slice(-6)}_trunc`;
  const jan25 = new Date("2027-01-25T09:00:00.000Z");
  const feb15 = new Date("2027-02-15T09:00:00.000Z");
  await seedStarterAndUpgrade(database, tenantId, {
    starterPayId,
    upgradePayId,
    subDodoId,
    starterCredits: 200,
    starterEndsAt: jan20,
    upgradeStartsAt: jan20,
    upgradeEndsAt: new Date("2027-02-20T09:00:00.000Z"),
  });
  await refundUpgradeAndAssert(database, tenantId, { upgradePayId, subDodoId, now: jan25 });
  expect(await readSubState(database, tenantId, jan25, 0)).toMatchObject({
    state: "active",
    paidAccess: true,
    entitlement: "active",
    planKey: "starter",
    periodEnd: feb10,
  });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, jan25))).available).toBe(200);
  expect(await database.withTenant(tenantId, (tx) => hasEarlierValidTerm(tx, upgradePayId, feb15))).toBe(false);
  expect(await readSubState(database, tenantId, feb15, 0)).toMatchObject({
    state: "ended",
    paidAccess: false,
    entitlement: "expired",
    periodEnd: feb10,
  });
}, 30_000);
