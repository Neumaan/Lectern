import type { TenantTransaction } from "@acme/db";
import { expect, test } from "vitest";
import { readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  applyWithStatus,
  createReversalWork,
  jan10,
  listEntries,
  listUnbalanced,
  mar10,
  seedGrantedPack,
} from "./reversals-fixture.ts";

const openAccount = provisionedAccounts();

async function runHoldDuringDispute() {
  const acct = await openAccount(jan10);
  const payId = `pay_${acct.tenantId.slice(-6)}_hd`;
  const work = createReversalWork(acct.database, () => jan10);
  await seedGrantedPack(acct.database, acct.tenantId, { paymentId: payId });
  await work.hold(acct.tenantId, {
    key: "during-dispute",
    steps: [{ key: "only", expectedCostMicros: 500_000 }],
    approvedCredits: 50,
  });
  await applyWithStatus(acct.database, acct.tenantId, {
    now: jan10,
    statuses: { disputeStatus: "dispute_opened" },
    reversal: {
      paymentId: payId,
      orderKind: "pack",
      refunds: [],
      disputes: [{ dispute_status: "dispute_opened" }],
    },
  });
  await work.startStep(acct.tenantId, "during-dispute", "only");
  await work.settle(acct.tenantId, "during-dispute", {
    result: "completed",
    usage: [{ step: "only", costMicros: 200_000 }],
  });
  const frozen = await acct.database.withTenant(acct.tenantId, (tx) => readWallet(tx, jan10));
  expect(frozen.available).toBe(0);
  expect(frozen.batches).toEqual([
    { source: "pack", credits: 100, remaining: 80, startsAt: jan10, expiresAt: mar10, frozen: true },
  ]);
  await applyWithStatus(acct.database, acct.tenantId, {
    now: jan10,
    statuses: { disputeStatus: "dispute_won" },
    reversal: { paymentId: payId, orderKind: "pack", refunds: [], disputes: [{ dispute_status: "dispute_won" }] },
  });
  return (await acct.database.withTenant(acct.tenantId, (tx) => readWallet(tx, jan10))).available;
}

async function runHoldDuringFullRefund() {
  const acct = await openAccount(jan10);
  const payId = `pay_${acct.tenantId.slice(-6)}_hr`;
  const work = createReversalWork(acct.database, () => jan10);
  await seedGrantedPack(acct.database, acct.tenantId, { paymentId: payId });
  await work.hold(acct.tenantId, {
    key: "during-refund",
    steps: [{ key: "only", expectedCostMicros: 500_000 }],
    approvedCredits: 50,
  });
  await applyWithStatus(acct.database, acct.tenantId, {
    now: jan10,
    statuses: { refundStatus: "full" },
    reversal: {
      paymentId: payId,
      orderKind: "pack",
      refunds: [{ status: "succeeded", is_partial: false }],
      disputes: [],
    },
  });
  await work.startStep(acct.tenantId, "during-refund", "only");
  await work.settle(acct.tenantId, "during-refund", {
    result: "cancelled",
    usage: [{ step: "only", costMicros: 150_000 }],
  });
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => acct.database.withTenant(acct.tenantId, fn);
  expect(await listEntries(inTenant)).toEqual([
    `grant 100 ${payId}`,
    `hold -50 ${payId}`,
    `reversal -50 ${payId}`,
    `release 50 ${payId}`,
    `charge -15 ${payId}`,
    `reversal -35 ${payId}`,
  ]);
  expect(await listUnbalanced(inTenant)).toEqual([]);
  return (await inTenant((tx) => readWallet(tx, jan10))).available;
}

test("credits held during an open dispute and during a full refund still settle normally", async () => {
  expect(await runHoldDuringDispute()).toBe(80);
  expect(await runHoldDuringFullRefund()).toBe(0);
}, 30_000);
