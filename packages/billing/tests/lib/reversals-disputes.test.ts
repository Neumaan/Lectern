import type { TenantTransaction } from "@acme/db";
import { expect, test } from "vitest";
import { readSubscriptionState, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  applyWithStatus,
  createReversalWork,
  jan10,
  jan20,
  listEntries,
  listUnbalanced,
  seedStarterPlan,
} from "./reversals-fixture.ts";

const openAccount = provisionedAccounts();

async function assertLostLedger(
  ctx: Awaited<ReturnType<typeof openAccount>>,
  grantKey: string,
  subDodoId: string,
) {
  const subAfterLoss = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: jan20 }),
  );
  expect(subAfterLoss).toMatchObject({ state: "ended", paidAccess: false });
  const inTenant = <T>(work: (tx: TenantTransaction) => Promise<T>) => ctx.database.withTenant(ctx.tenantId, work);
  const wallet = await inTenant((tx) => readWallet(tx, jan20));
  expect(wallet.available).toBe(0);
  expect(wallet.batches).toEqual([]);
  expect(await listEntries(inTenant)).toEqual([
    `grant 300 ${grantKey}`,
    `hold -80 ${grantKey}`,
    `release 80 ${grantKey}`,
    `charge -80 ${grantKey}`,
    `reversal -220 ${grantKey}`,
  ]);
  expect(await listUnbalanced(inTenant)).toEqual([]);
  expect(subDodoId.startsWith("sub_")).toBe(true);
}

test("lost dispute removes unused credits once, keeps spent credits settled with zero debt, and flags stopping renewal", async () => {
  const { tenantId, database } = await openAccount(jan10);
  const planPayId = `pay_${tenantId.slice(-6)}_lost`;
  const subDodoId = `sub_${tenantId.slice(-6)}_lost`;
  let current = jan10;
  const work = createReversalWork(database, () => current);
  const grantKey = await seedStarterPlan(database, tenantId, { paymentId: planPayId, subDodoId });
  await work.hold(tenantId, {
    key: "spent-before-loss",
    steps: [{ key: "only", expectedCostMicros: 800_000 }],
    approvedCredits: 80,
  });
  await work.settle(tenantId, "spent-before-loss", { result: "completed" });
  current = jan20;
  const reversal = {
    paymentId: planPayId,
    orderKind: "plan" as const,
    dodoSubscriptionId: subDodoId,
    refunds: [],
    disputes: [{ dispute_status: "dispute_lost" }],
  };
  const firstLoss = await applyWithStatus(database, tenantId, {
    now: jan20,
    statuses: { disputeStatus: "dispute_lost" },
    reversal,
  });
  expect(firstLoss).toEqual({
    action: "reversed",
    disputeState: "lost",
    refundState: "none",
    hasEarlierValidTerm: false,
    stopRenewalInDodo: true,
    dodoSubscriptionId: subDodoId,
  });
  expect(await applyWithStatus(database, tenantId, { now: jan20, reversal })).toEqual(firstLoss);
  await assertLostLedger({ tenantId, database, label: "" }, grantKey, subDodoId);
}, 30_000);
