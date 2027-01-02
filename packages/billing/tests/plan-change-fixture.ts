import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { correctCredits } from "../index.ts";
import {
  seedBillingOrderRow,
  seedPaymentRow,
  seedPendingChangeTx,
  seedSubscriptionRow,
  seedTermRow,
  type SeedPendingRowInput,
} from "./billing-test-seed.ts";

export type SeedSubscriptionInput = {
  signupTime: Date;
  periodEnd: Date;
  planKey: "starter" | "plus" | "pro" | "hidden";
  intervalMonths: 1 | 12;
  monthlyCredits: number;
  usdCents: number;
  taxIncluded?: boolean;
  productId: string;
  settingsVersion?: number;
  requestKey?: string;
  dodoStatus?: string;
  cancelAtPeriodEnd?: boolean;
  endedAt?: Date | null;
  renewalFailed?: boolean;
  remainingCredits?: number;
  monthStartsAt?: Date;
  monthEndsAt?: Date;
  monthKey?: string;
  subDodoIdPrefix?: string;
  paymentPrefix?: string;
};

async function seedInitialCredits(
  tx: TenantTransaction,
  ids: { subscriptionId: string; initialPaymentId: string; suffix: string },
  input: SeedSubscriptionInput,
): Promise<void> {
  if (input.remainingCredits === undefined) return;
  const grantStart = input.monthStartsAt ?? input.signupTime;
  const grantEnd = input.monthEndsAt ?? input.periodEnd;
  const monthKey = input.monthKey ?? grantStart.toISOString().slice(0, 10);
  const [grantRow] = await tx.execute(
    `INSERT INTO app.credit_grants (tenant_id, source_kind, source_key, amount, remaining, starts_at,
        expires_at, dodo_payment_id, created_at)
      VALUES (app.current_tenant_id(), 'plan', $1, $2, $2, $3, $4, $5, $3)
      RETURNING id`,
    [`${ids.subscriptionId}:${monthKey}`, input.monthlyCredits, grantStart, grantEnd, ids.initialPaymentId],
  );
  await tx.execute(
    `INSERT INTO app.credit_entries (tenant_id, grant_id, kind, amount, created_at)
      VALUES (app.current_tenant_id(), $1, 'grant', $2, $3)`,
    [String(grantRow?.["id"]), input.monthlyCredits, grantStart],
  );
  if (input.remainingCredits < input.monthlyCredits) {
    await correctCredits(
      tx,
      {
        key: `spend-${ids.suffix}`,
        credits: input.remainingCredits - input.monthlyCredits,
        reason: "Simulate credits spent",
        operator: "test",
      },
      grantStart,
    );
  }
}

async function seedPlanOrderAndPayments(
  tx: TenantTransaction,
  input: SeedSubscriptionInput,
  ids: { subDodoId: string; initialPaymentId: string; suffix: string },
): Promise<string> {
  const orderId = await seedBillingOrderRow(tx, {
    requestKey: input.requestKey ?? "0199f0c0-0000-7000-8000-000000000010",
    kind: "plan",
    offerKey: input.planKey,
    intervalMonths: input.intervalMonths,
    usdCents: input.usdCents,
    taxIncluded: input.taxIncluded ?? false,
    credits: input.monthlyCredits,
    productId: input.productId,
    settingsVersion: input.settingsVersion ?? 4,
    status: "paid",
    createdAt: input.signupTime,
  });
  await seedPaymentRow(tx, {
    paymentId: ids.initialPaymentId,
    orderId,
    subscriptionId: ids.subDodoId,
    totalCents: input.usdCents,
    status: "succeeded",
    chargedAt: input.signupTime,
  });
  if (input.renewalFailed === true) {
    await seedPaymentRow(tx, {
      paymentId: `${input.paymentPrefix ?? "pay_failed"}_fail_${ids.suffix}`,
      orderId,
      subscriptionId: ids.subDodoId,
      totalCents: input.usdCents,
      status: "failed",
      chargedAt: input.periodEnd,
    });
  }
  return orderId;
}

/** Seeds a paid plan order, initial payment, subscription, term, and optional credit grant for one tenant. */
export async function seedPlanSubscription(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: SeedSubscriptionInput,
) {
  const suffix = tenantId.slice(-8);
  const subDodoId = `${input.subDodoIdPrefix ?? "sub"}_${suffix}`;
  const initialPaymentId = `${input.paymentPrefix ?? "pay_initial"}_${suffix}`;
  return database.withTenant(tenantId, async (tx) => {
    const orderId = await seedPlanOrderAndPayments(tx, input, { subDodoId, initialPaymentId, suffix });
    const subscriptionId = await seedSubscriptionRow(tx, {
      orderId,
      dodoSubscriptionId: subDodoId,
      dodoStatus: input.dodoStatus ?? "active",
      cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
      endedAt: input.endedAt ?? null,
      createdAt: input.signupTime,
    });
    await seedTermRow(tx, {
      subscriptionId,
      paymentId: initialPaymentId,
      planKey: input.planKey,
      intervalMonths: input.intervalMonths,
      usdCents: input.usdCents,
      taxIncluded: input.taxIncluded ?? false,
      monthlyCredits: input.monthlyCredits,
      productId: input.productId,
      settingsVersion: input.settingsVersion ?? 4,
      startsAt: input.signupTime,
      endsAt: input.periodEnd,
    });
    await seedInitialCredits(tx, { subscriptionId, initialPaymentId, suffix }, input);
    return { orderId, subscriptionId, subDodoId, initialPaymentId };
  });
}

type RecoveryTermInput = {
  orderId: string;
  subscriptionId: string;
  subDodoId: string;
  chargedAt: Date;
  startsAt: Date;
  endsAt: Date;
  usdCents?: number;
  monthlyCredits?: number;
  planKey?: string;
  productId?: string;
  markActive?: boolean;
};

/** Inserts a succeeded recovery payment and its new subscription term (and optionally marks the subscription active). */
export async function recordRecoveryTerm(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: RecoveryTermInput,
): Promise<void> {
  const paymentId = `pay_recovery_${tenantId.slice(-8)}`;
  const usdCents = input.usdCents ?? 2900;
  await database.withTenant(tenantId, async (tx) => {
    await seedPaymentRow(tx, {
      paymentId,
      orderId: input.orderId,
      subscriptionId: input.subDodoId,
      totalCents: usdCents,
      status: "succeeded",
      chargedAt: input.chargedAt,
    });
    await seedTermRow(tx, {
      subscriptionId: input.subscriptionId,
      paymentId,
      planKey: input.planKey ?? "plus",
      intervalMonths: 1,
      usdCents,
      monthlyCredits: input.monthlyCredits ?? 750,
      productId: input.productId ?? "plus-1",
      settingsVersion: 4,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    if (input.markActive === true) {
      await tx.execute(
        "UPDATE app.subscriptions SET dodo_status = 'active' WHERE tenant_id = app.current_tenant_id() AND id = $1",
        [input.subscriptionId],
      );
    }
  });
}

type PendingChangeRowInput = Omit<SeedPendingRowInput, "orderId" | "actionUrl" | "dodoPaymentId">;

/** Inserts a pending plan change row directly for upgrade-replacement and reconciliation tests. */
export async function insertPendingChangeRow(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: PendingChangeRowInput,
): Promise<void> {
  await database.withTenant(tenantId, (tx) => seedPendingChangeTx(tx, input));
}

type RefusalCase<TSeed> = {
  seed: TSeed;
  salesOpen: boolean;
  mode: "preview" | "start";
  key: string;
  reason: string;
};

function isExpectedRefusal(actual: unknown, reason: string): boolean {
  if (typeof actual !== "object" || actual === null) return false;
  const status = "status" in actual ? actual.status : undefined;
  const actualReason = "reason" in actual ? actual.reason : undefined;
  return status === "refused" && actualReason === reason;
}

/** Runs preview/start refusal assertions against seeded accounts and returns the observed results. */
export async function assertUpgradeRefusalCases<TSeed>(
  cases: readonly RefusalCase<TSeed>[],
  runCase: (item: RefusalCase<TSeed>) => Promise<unknown>,
): Promise<unknown[]> {
  const results: unknown[] = [];
  for (const item of cases) {
    const actual = await runCase(item);
    results.push(actual);
    if (!isExpectedRefusal(actual, item.reason)) {
      throw new Error(`Expected { status: "refused", reason: "${item.reason}" }, got ${JSON.stringify(actual)}`);
    }
  }
  return results;
}
