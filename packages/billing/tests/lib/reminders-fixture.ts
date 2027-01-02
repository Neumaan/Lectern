import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { z } from "zod";
import {
  createWork,
  maybeQueueLowCreditNotice,
  queuePackExpiryReminders,
  type CreditRules,
  type ReminderNotice,
} from "../../index.ts";
import {
  queueEmailRow,
  readEmailRows,
  seedBillingOrderRow,
  seedPaymentRow,
  seedSubscriptionRow,
  seedTermRow,
} from "../billing-test-seed.ts";

export const baseStart = new Date("2027-01-15T03:00:00.000Z");

const creditRules: CreditRules = {
  version: 1,
  providerCostMicrosPerCredit: 10_000,
  minimumChargeCredits: 1,
  estimateMarginPercent: 0,
  unknownCostHoldHours: 24,
};

const idRowSchema = z.object({ id: z.string() });
const emailRowSchema = z.object({
  message_key: z.string(),
  notice: z.string(),
  values: z.record(z.string(), z.union([z.string(), z.number()])),
});

function queueReminderMessage(tx: TenantTransaction, message: ReminderNotice, now: Date): Promise<boolean> {
  return queueEmailRow(tx, message, now);
}

export async function readQueuedMessages(database: Pick<Database, "withTenant">, tenantId: TenantId) {
  const rows = await readEmailRows(database, tenantId);
  return rows.map((row) => emailRowSchema.parse(row));
}

export function runLowCreditCheck(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { enabled: boolean; now: Date; thresholdPercent?: number; graceDays?: number },
) {
  return database.withTenant(tenantId, (tx) =>
    maybeQueueLowCreditNotice(tx, {
      enabled: input.enabled,
      thresholdPercent: input.thresholdPercent ?? 20,
      graceDays: input.graceDays ?? 7,
      now: input.now,
      queue: (innerTx, message) => queueReminderMessage(innerTx, message, input.now),
    }),
  );
}

export function runPackReminders(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { enabled: boolean; now: Date; queueAt?: Date; reminderDays?: number[] },
) {
  const queueAt = input.queueAt ?? input.now;
  return database.withTenant(tenantId, (tx) =>
    queuePackExpiryReminders(tx, {
      enabled: input.enabled,
      reminderDays: input.reminderDays ?? [14, 3],
      now: input.now,
      queue: (innerTx, message) => queueReminderMessage(innerTx, message, queueAt),
    }),
  );
}

type ActiveSubSeed = {
  requestKey: string;
  paymentId: string;
  subscriptionId: string;
  monthlyCredits: number;
  start: Date;
  end: Date;
  endedAt?: Date | null;
};

async function insertActiveSubOrder(tx: TenantTransaction, input: ActiveSubSeed): Promise<string> {
  const orderId = await seedBillingOrderRow(tx, {
    requestKey: input.requestKey,
    kind: "plan",
    offerKey: "starter",
    intervalMonths: 1,
    usdCents: 1500,
    credits: input.monthlyCredits,
    productId: "starter-1",
    status: "paid",
    createdAt: input.start,
  });
  await seedPaymentRow(tx, {
    paymentId: input.paymentId,
    orderId,
    subscriptionId: input.subscriptionId,
    totalCents: 1500,
    status: "succeeded",
    chargedAt: input.start,
  });
  return orderId;
}

export async function seedActiveSubscription(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: ActiveSubSeed,
): Promise<{ subId: string }> {
  return database.withTenant(tenantId, async (tx) => {
    const orderId = await insertActiveSubOrder(tx, input);
    const subId = await seedSubscriptionRow(tx, {
      orderId,
      dodoSubscriptionId: input.subscriptionId,
      dodoStatus: input.endedAt ? "cancelled" : "active",
      endedAt: input.endedAt ?? null,
      createdAt: input.start,
    });
    await seedTermRow(tx, {
      subscriptionId: subId,
      paymentId: input.paymentId,
      planKey: "starter",
      intervalMonths: 1,
      usdCents: 1500,
      monthlyCredits: input.monthlyCredits,
      productId: "starter-1",
      startsAt: input.start,
      endsAt: input.end,
    });
    return { subId };
  });
}

export async function chargeCredits(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  input: { actionKey: string; credits: number; now: Date },
): Promise<void> {
  const work = createWork({
    database,
    logger: createLogger({ write: () => undefined }),
    now: () => input.now,
    rules: () => Promise.resolve(creditRules),
    paidAccess: () => Promise.resolve(true),
  });
  const held = await work.hold(tenantId, {
    key: input.actionKey,
    steps: [{ key: "work", expectedCostMicros: input.credits * creditRules.providerCostMicrosPerCredit }],
    approvedCredits: input.credits,
  });
  if (held.status !== "held") throw new Error(`Expected hold to succeed, got ${held.reason}`);
  await work.startStep(tenantId, input.actionKey, "work");
  await work.settle(tenantId, input.actionKey, { result: "completed" });
}

export async function findGrantId(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  sourceKind: "plan" | "pack",
  sourceKey: string,
): Promise<string> {
  const [row] = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `SELECT id FROM app.credit_grants
        WHERE tenant_id = app.current_tenant_id() AND source_kind = $1 AND source_key = $2`,
      [sourceKind, sourceKey],
    ),
  );
  return idRowSchema.parse(row).id;
}
