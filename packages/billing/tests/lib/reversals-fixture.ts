import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { expect } from "vitest";
import {
  addUtcMonths,
  applyPaymentReversal,
  createWork,
  grantCredits,
  type CreditRules,
  type ReversalInput,
} from "../../index.ts";
import { seedBillingOrderRow, seedPaymentRow, seedSubscriptionRow, seedTermRow } from "../billing-test-seed.ts";
import { listEntries, listUnbalanced } from "../credit-fixture.ts";

export { listEntries, listUnbalanced };

export const jan10 = new Date("2027-01-10T09:00:00.000Z");
export const jan20 = new Date("2027-01-20T09:00:00.000Z");
export const feb10 = addUtcMonths(jan10, 1);
export const mar10 = addUtcMonths(jan10, 2);

const noMarginRules: CreditRules = {
  version: 1,
  providerCostMicrosPerCredit: 10_000,
  minimumChargeCredits: 1,
  estimateMarginPercent: 0,
  unknownCostHoldHours: 24,
};

let orderCounter = 0;
const nextRequestKey = () => `0199f0c0-0000-7000-8000-${String(++orderCounter).padStart(12, "0")}`;

export function createReversalWork(database: Pick<Database, "withTenant">, now: () => Date) {
  return createWork({
    database,
    logger: createLogger({ write: () => undefined }),
    now,
    rules: () => Promise.resolve(noMarginRules),
    paidAccess: () => Promise.resolve(true),
  });
}

type PaymentStatuses = { refundStatus?: "partial" | "full" | null; disputeStatus?: string | null };

type ReversalOrderInput = PaymentStatuses & {
  kind: "plan" | "pack" | "upgrade";
  offerKey: string;
  paymentId: string;
  subscriptionId?: string;
  intervalMonths?: number;
  validDays?: number;
  usdCents: number;
  credits: number;
  chargedAt: Date;
};

async function seedReversalOrderAndPayment(tx: TenantTransaction, input: ReversalOrderInput): Promise<string> {
  const orderId = await seedBillingOrderRow(tx, {
    requestKey: nextRequestKey(),
    kind: input.kind,
    offerKey: input.offerKey,
    intervalMonths: input.intervalMonths ?? null,
    validDays: input.validDays ?? null,
    usdCents: input.usdCents,
    credits: input.credits,
    productId: `${input.offerKey}-prod`,
    status: "paid",
    createdAt: input.chargedAt,
  });
  await seedPaymentRow(tx, {
    paymentId: input.paymentId,
    orderId,
    subscriptionId: input.subscriptionId ?? null,
    totalCents: input.usdCents,
    taxCents: 0,
    status: "succeeded",
    refundStatus: input.refundStatus ?? null,
    disputeStatus: input.disputeStatus ?? null,
    chargedAt: input.chargedAt,
  });
  return orderId;
}

type ReversalSubInput = {
  orderId: string;
  dodoSubscriptionId: string;
  paymentId: string;
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  monthlyCredits: number;
  startsAt: Date;
  endsAt: Date;
};

async function seedReversalSubAndTerm(tx: TenantTransaction, input: ReversalSubInput): Promise<string> {
  const subscriptionId = await seedSubscriptionRow(tx, {
    orderId: input.orderId,
    dodoSubscriptionId: input.dodoSubscriptionId,
    createdAt: input.startsAt,
  });
  await seedTermRow(tx, {
    subscriptionId,
    paymentId: input.paymentId,
    planKey: input.planKey,
    intervalMonths: input.intervalMonths,
    usdCents: input.usdCents,
    monthlyCredits: input.monthlyCredits,
    productId: `${input.planKey}-prod`,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  });
  return subscriptionId;
}

async function setPaymentStatuses(tx: TenantTransaction, paymentId: string, statuses: PaymentStatuses) {
  await tx.execute(
    `UPDATE app.payments SET refund_status = $2, dispute_status = $3
      WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1`,
    [paymentId, statuses.refundStatus ?? null, statuses.disputeStatus ?? null],
  );
}

export async function seedGrantedPack(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: PaymentStatuses & { paymentId: string; credits?: number },
): Promise<void> {
  const credits = input.credits ?? 100;
  await database.withTenant(tenantId, async (tx) => {
    await seedReversalOrderAndPayment(tx, {
      ...input,
      kind: "pack",
      offerKey: "small",
      validDays: 365,
      usdCents: 600,
      credits,
      chargedAt: jan10,
    });
    const grant = { source: "pack" as const, key: input.paymentId, credits, startsAt: jan10, expiresAt: mar10 };
    await grantCredits(tx, { ...grant, paymentId: input.paymentId }, jan10);
  });
}

async function seedStarterGrantTx(
  tx: TenantTransaction,
  input: { paymentId: string; subDodoId: string; credits: number; grantCredits?: number; endsAt: Date },
): Promise<string> {
  const base = { intervalMonths: 1, usdCents: 1500, paymentId: input.paymentId };
  const orderId = await seedReversalOrderAndPayment(tx, {
    ...base,
    kind: "plan",
    offerKey: "starter",
    subscriptionId: input.subDodoId,
    credits: input.credits,
    chargedAt: jan10,
  });
  const subId = await seedReversalSubAndTerm(tx, {
    ...base,
    orderId,
    dodoSubscriptionId: input.subDodoId,
    planKey: "starter",
    monthlyCredits: input.credits,
    startsAt: jan10,
    endsAt: input.endsAt,
  });
  const grant = { source: "plan" as const, key: `${subId}:2027-01-10`, startsAt: jan10, expiresAt: feb10 };
  await grantCredits(
    tx,
    { ...grant, credits: input.grantCredits ?? input.credits, paymentId: input.paymentId },
    jan10,
  );
  return subId;
}

export async function seedStarterPlan(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { paymentId: string; subDodoId: string; credits?: number; endsAt?: Date },
): Promise<string> {
  const subId = await database.withTenant(tenantId, (tx) =>
    seedStarterGrantTx(tx, { ...input, credits: input.credits ?? 300, endsAt: input.endsAt ?? feb10 }),
  );
  return `${subId}:2027-01-10`;
}

export async function seedStarterAndUpgrade(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: {
    starterPayId: string;
    upgradePayId: string;
    subDodoId: string;
    starterCredits: number;
    starterEndsAt: Date;
    upgradeStartsAt: Date;
    upgradeEndsAt: Date;
  },
): Promise<void> {
  await database.withTenant(tenantId, async (tx) => {
    const subId = await seedStarterGrantTx(tx, {
      paymentId: input.starterPayId,
      subDodoId: input.subDodoId,
      credits: input.starterCredits,
      grantCredits: 200,
      endsAt: input.starterEndsAt,
    });
    await seedUpgradeOrderAndGrant(tx, subId, input);
  });
}

async function seedUpgradeOrderAndGrant(
  tx: TenantTransaction,
  subId: string,
  input: { upgradePayId: string; subDodoId: string; upgradeStartsAt: Date; upgradeEndsAt: Date },
): Promise<void> {
  const shared = { paymentId: input.upgradePayId, intervalMonths: 1, usdCents: 2900 };
  await seedReversalOrderAndPayment(tx, {
    ...shared,
    kind: "upgrade",
    offerKey: "plus",
    subscriptionId: input.subDodoId,
    credits: 750,
    chargedAt: jan20,
  });
  await seedTermRow(tx, {
    ...shared,
    subscriptionId: subId,
    planKey: "plus",
    monthlyCredits: 750,
    productId: "plus-prod",
    startsAt: input.upgradeStartsAt,
    endsAt: input.upgradeEndsAt,
    createdAt: jan20,
  });
  const grant = { source: "upgrade" as const, key: input.upgradePayId, credits: 750, startsAt: jan20 };
  await grantCredits(tx, { ...grant, expiresAt: input.upgradeEndsAt, paymentId: input.upgradePayId }, jan20);
}

export function applyWithStatus(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { now: Date; reversal: ReversalInput; statuses?: PaymentStatuses },
) {
  return database.withTenant(tenantId, async (tx) => {
    if (input.statuses) await setPaymentStatuses(tx, input.reversal.paymentId, input.statuses);
    return applyPaymentReversal(tx, { now: input.now }, input.reversal);
  });
}

export async function refundUpgradeAndAssert(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { upgradePayId: string; subDodoId: string; now: Date },
): Promise<void> {
  const outcome = await applyWithStatus(database, tenantId, {
    now: input.now,
    statuses: { refundStatus: "full" },
    reversal: {
      paymentId: input.upgradePayId,
      orderKind: "upgrade",
      dodoSubscriptionId: input.subDodoId,
      refunds: [{ status: "succeeded", is_partial: false }],
      disputes: [],
    },
  });
  expect(outcome).toEqual({
    action: "reversed",
    disputeState: "none",
    refundState: "full",
    hasEarlierValidTerm: true,
    stopRenewalInDodo: false,
    dodoSubscriptionId: input.subDodoId,
  });
}
