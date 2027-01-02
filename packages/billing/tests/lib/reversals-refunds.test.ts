import type { TenantTransaction } from "@acme/db";
import { expect, test } from "vitest";
import { hasEarlierValidTerm, readWallet, recordMismatch } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { defaultOpsTenantId } from "../dodo-records-fixture.ts";
import {
  applyWithStatus,
  createReversalWork,
  feb10,
  jan10,
  jan20,
  listEntries,
  listUnbalanced,
  mar10,
  refundUpgradeAndAssert,
  seedGrantedPack,
  seedStarterAndUpgrade,
} from "./reversals-fixture.ts";

const openAccount = provisionedAccounts();

test("refunded upgrade removes only the upgrade's unused credits and lets an earlier valid term continue", async () => {
  const { tenantId, database } = await openAccount(jan10);
  const starterPayId = `pay_${tenantId.slice(-6)}_starter`;
  const upgradePayId = `pay_${tenantId.slice(-6)}_upgrade`;
  const subDodoId = `sub_${tenantId.slice(-6)}_up`;
  await seedStarterAndUpgrade(database, tenantId, {
    starterPayId,
    upgradePayId,
    subDodoId,
    starterCredits: 300,
    starterEndsAt: feb10,
    upgradeStartsAt: feb10,
    upgradeEndsAt: mar10,
  });
  expect(await database.withTenant(tenantId, (tx) => hasEarlierValidTerm(tx, upgradePayId, jan20))).toBe(true);
  expect(await database.withTenant(tenantId, (tx) => hasEarlierValidTerm(tx, starterPayId, jan20))).toBe(false);
  await refundUpgradeAndAssert(database, tenantId, { upgradePayId, subDodoId, now: jan20 });
  const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, jan20));
  expect(wallet.available).toBe(200);
  expect(wallet.batches).toEqual([
    { source: "plan", credits: 200, remaining: 200, startsAt: jan10, expiresAt: feb10, frozen: false },
  ]);
}, 30_000);

async function spendPackPart(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof openAccount>>["tenantId"],
  packPayId: string,
) {
  const work = createReversalWork(database, () => jan10);
  await seedGrantedPack(database, tenantId, { paymentId: packPayId });
  await work.hold(tenantId, {
    key: "part-of-pack",
    steps: [{ key: "only", expectedCostMicros: 350_000 }],
    approvedCredits: 35,
  });
  await work.settle(tenantId, "part-of-pack", { result: "completed" });
}

test("full refund after part of a pack was spent removes only remaining pack credits with no debt", async () => {
  const { tenantId, database } = await openAccount(jan10);
  const packPayId = `pay_${tenantId.slice(-6)}_partspent`;
  await spendPackPart(database, tenantId, packPayId);
  const reversal = {
    paymentId: packPayId,
    orderKind: "pack" as const,
    refunds: [{ status: "succeeded" as const, is_partial: false }],
    disputes: [],
  };
  const first = await applyWithStatus(database, tenantId, {
    now: jan20,
    statuses: { refundStatus: "full" },
    reversal,
  });
  expect(first).toEqual({
    action: "reversed",
    disputeState: "none",
    refundState: "full",
    hasEarlierValidTerm: false,
    stopRenewalInDodo: false,
  });
  expect(await applyWithStatus(database, tenantId, { now: jan20, reversal })).toEqual(first);
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, fn);
  expect((await inTenant((tx) => readWallet(tx, jan20))).available).toBe(0);
  expect(await listEntries(inTenant)).toEqual([
    `grant 100 ${packPayId}`,
    `hold -35 ${packPayId}`,
    `release 35 ${packPayId}`,
    `charge -35 ${packPayId}`,
    `reversal -65 ${packPayId}`,
  ]);
  expect(await listUnbalanced(inTenant)).toEqual([]);
}, 30_000);

async function assertPartialMismatchRecorded(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof openAccount>>["tenantId"],
  packPayId: string,
) {
  const partial = await applyWithStatus(database, tenantId, {
    now: jan20,
    reversal: {
      paymentId: packPayId,
      orderKind: "pack",
      refunds: [{ status: "succeeded", is_partial: true }],
      disputes: [],
    },
  });
  expect(partial).toEqual({
    action: "partial_refund",
    disputeState: "none",
    refundState: "partial",
    hasEarlierValidTerm: false,
    stopRenewalInDodo: false,
    mismatch: { kind: "partial_refund", reference: packPayId },
  });
  if (partial.mismatch === undefined) throw new Error("Expected partial_refund mismatch");
  const finding = { ...partial.mismatch, accountTenantId: tenantId };
  await recordMismatch(database, defaultOpsTenantId, finding, { now: jan20 });
  await recordMismatch(database, defaultOpsTenantId, finding, { now: jan20 });
  const mismatches = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "SELECT kind, dodo_reference, account_tenant_id FROM app.billing_mismatches WHERE dodo_reference = $1",
      [packPayId],
    ),
  );
  expect(mismatches).toEqual([{ kind: "partial_refund", dodo_reference: packPayId, account_tenant_id: tenantId }]);
}

test("partial refund leaves credits completely unchanged and reports a partial_refund mismatch for the billing report", async () => {
  const { tenantId, database } = await openAccount(jan10);
  const packPayId = `pay_${tenantId.slice(-6)}_partial`;
  await seedGrantedPack(database, tenantId, { paymentId: packPayId, refundStatus: "partial" });
  const pending = await applyWithStatus(database, tenantId, {
    now: jan20,
    reversal: {
      paymentId: packPayId,
      orderKind: "pack",
      refunds: [{ status: "pending", is_partial: true }],
      disputes: [],
    },
  });
  expect(pending).toEqual({
    action: "none",
    disputeState: "none",
    refundState: "none",
    hasEarlierValidTerm: false,
    stopRenewalInDodo: false,
  });
  await assertPartialMismatchRecorded(database, tenantId, packPayId);
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, fn);
  expect((await inTenant((tx) => readWallet(tx, jan20))).available).toBe(100);
  expect(await listEntries(inTenant)).toEqual([`grant 100 ${packPayId}`]);
}, 30_000);
