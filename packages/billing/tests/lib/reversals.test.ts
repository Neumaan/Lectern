import { expect, test } from "vitest";
import { classifyDisputeState, classifyRefundState, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { readSubState } from "../plan-change-assertions.ts";
import { applyWithStatus, jan10, jan20, seedGrantedPack, seedStarterPlan } from "./reversals-fixture.ts";

const openAccount = provisionedAccounts();

test("classifyDisputeState classifies dispute statuses with lost > open > won > none precedence", () => {
  expect(classifyDisputeState([])).toBe("none");
  expect(classifyDisputeState([{ dispute_status: "unknown" }])).toBe("none");
  expect(classifyDisputeState([{ dispute_status: "dispute_opened" }])).toBe("open");
  expect(classifyDisputeState([{ dispute_status: "dispute_challenged" }])).toBe("open");
  expect(classifyDisputeState([{ dispute_status: "dispute_won" }])).toBe("won");
  expect(classifyDisputeState([{ dispute_status: "dispute_lost" }])).toBe("lost");
  expect(classifyDisputeState([{ dispute_status: "dispute_accepted" }])).toBe("lost");
  expect(classifyDisputeState([{ dispute_status: "dispute_expired" }])).toBe("lost");
  expect(classifyDisputeState([{ dispute_status: "dispute_cancelled" }])).toBe("lost");
  expect(classifyDisputeState([{ dispute_status: "dispute_won" }, { dispute_status: "dispute_opened" }])).toBe(
    "open",
  );
  expect(classifyDisputeState([{ dispute_status: "dispute_opened" }, { dispute_status: "dispute_lost" }])).toBe(
    "lost",
  );
});

test("classifyRefundState distinguishes succeeded full and partial refunds from pending and failed", () => {
  expect(classifyRefundState([])).toBe("none");
  expect(classifyRefundState([{ status: "pending", is_partial: false }])).toBe("none");
  expect(classifyRefundState([{ status: "failed", is_partial: false }])).toBe("none");
  expect(classifyRefundState([{ status: "succeeded", is_partial: true }])).toBe("partial");
  expect(classifyRefundState([{ status: "succeeded", is_partial: false }])).toBe("full");
  expect(classifyRefundState([{ status: "succeeded" }])).toBe("full");
  expect(
    classifyRefundState([
      { status: "succeeded", is_partial: true },
      { status: "succeeded", is_partial: false },
    ]),
  ).toBe("full");
});

async function assertPackDisputeFrozen(ctx: Awaited<ReturnType<typeof openAccount>>, packPayId: string) {
  const frozenPack = await applyWithStatus(ctx.database, ctx.tenantId, {
    now: jan20,
    statuses: { disputeStatus: "dispute_opened" },
    reversal: {
      paymentId: packPayId,
      orderKind: "pack",
      refunds: [],
      disputes: [{ dispute_status: "dispute_opened" }],
    },
  });
  expect(frozenPack).toEqual({
    action: "frozen",
    disputeState: "open",
    refundState: "none",
    hasEarlierValidTerm: false,
    stopRenewalInDodo: false,
  });
  const wallet = await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, jan20));
  expect(wallet.available).toBe(300);
  expect(wallet.batches.map((b) => ({ source: b.source, remaining: b.remaining, frozen: b.frozen }))).toEqual([
    { source: "plan", remaining: 300, frozen: false },
    { source: "pack", remaining: 100, frozen: true },
  ]);
}

async function assertPlanDisputeFrozen(
  ctx: Awaited<ReturnType<typeof openAccount>>,
  planPayId: string,
  subDodoId: string,
) {
  const frozenPlan = await applyWithStatus(ctx.database, ctx.tenantId, {
    now: jan20,
    statuses: { disputeStatus: "dispute_challenged" },
    reversal: {
      paymentId: planPayId,
      orderKind: "plan",
      dodoSubscriptionId: subDodoId,
      refunds: [],
      disputes: [{ dispute_status: "dispute_challenged" }],
    },
  });
  expect([frozenPlan.action, frozenPlan.stopRenewalInDodo]).toEqual(["frozen", false]);
  expect(await readSubState(ctx.database, ctx.tenantId, jan20)).toMatchObject({
    state: "active",
    paidAccess: true,
  });
}

test("open dispute freezes only that purchase's unused credits, keeps paid access, and win unfreezes them", async () => {
  const ctx = await openAccount(jan10);
  const planPayId = `pay_${ctx.tenantId.slice(-6)}_plan`;
  const packPayId = `pay_${ctx.tenantId.slice(-6)}_pack`;
  const subDodoId = `sub_${ctx.tenantId.slice(-6)}`;
  await seedStarterPlan(ctx.database, ctx.tenantId, { paymentId: planPayId, subDodoId });
  await seedGrantedPack(ctx.database, ctx.tenantId, { paymentId: packPayId });
  await assertPackDisputeFrozen(ctx, packPayId);
  await assertPlanDisputeFrozen(ctx, planPayId, subDodoId);

  const wonPack = await applyWithStatus(ctx.database, ctx.tenantId, {
    now: jan20,
    statuses: { disputeStatus: "dispute_won" },
    reversal: {
      paymentId: packPayId,
      orderKind: "pack",
      refunds: [],
      disputes: [{ dispute_status: "dispute_won" }],
    },
  });
  const wonPlan = await applyWithStatus(ctx.database, ctx.tenantId, {
    now: jan20,
    statuses: { disputeStatus: "dispute_won" },
    reversal: {
      paymentId: planPayId,
      orderKind: "plan",
      dodoSubscriptionId: subDodoId,
      refunds: [],
      disputes: [{ dispute_status: "dispute_won" }],
    },
  });
  expect([wonPack.action, wonPlan.action]).toEqual(["unfrozen", "unfrozen"]);
  const restored = await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, jan20));
  expect(restored.available).toBe(400);
  expect(restored.batches.every((b) => !b.frozen)).toBe(true);
}, 30_000);
