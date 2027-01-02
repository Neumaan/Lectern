import { expect, test } from "vitest";
import { addUtcMonths, grantCredits, setPaymentFrozen } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { seedPaymentRow, seedTermRow } from "../billing-test-seed.ts";
import {
  baseStart,
  chargeCredits,
  readQueuedMessages,
  runLowCreditCheck,
  seedActiveSubscription,
} from "./reminders-fixture.ts";

const openAccount = provisionedAccounts();

async function addSecondCreditMonth(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof openAccount>>["tenantId"],
  input: { subId: string; month1End: Date; month2End: Date },
) {
  await database.withTenant(tenantId, async (tx) => {
    const [sub] = await tx.execute<{ order_id: string; dodo_subscription_id: string }>(
      "SELECT order_id, dodo_subscription_id FROM app.subscriptions WHERE tenant_id = app.current_tenant_id() AND id = $1",
      [input.subId],
    );
    if (sub === undefined) throw new Error("Expected subscription row");
    await seedPaymentRow(tx, {
      paymentId: "pay_low_2",
      orderId: sub.order_id,
      subscriptionId: sub.dodo_subscription_id,
      totalCents: 1500,
      status: "succeeded",
      chargedAt: input.month1End,
    });
    await seedTermRow(tx, {
      subscriptionId: input.subId,
      paymentId: "pay_low_2",
      planKey: "starter",
      intervalMonths: 1,
      usdCents: 1500,
      monthlyCredits: 300,
      productId: "starter-1",
      startsAt: input.month1End,
      endsAt: input.month2End,
    });
  });
}

type ReminderAcc = Awaited<ReturnType<typeof openAccount>>;

async function seedPlanAndPackGrants(
  database: ReminderAcc["database"],
  tenantId: ReminderAcc["tenantId"],
  input: {
    planKey: string;
    planCredits: number;
    monthEnd: Date;
    packKey: string;
    packCredits: number;
    paymentId?: string;
  },
) {
  await database.withTenant(tenantId, async (tx) => {
    await grantCredits(
      tx,
      {
        source: "plan",
        key: input.planKey,
        credits: input.planCredits,
        startsAt: baseStart,
        expiresAt: input.monthEnd,
      },
      baseStart,
    );
    await grantCredits(
      tx,
      {
        source: "pack",
        key: input.packKey,
        credits: input.packCredits,
        startsAt: baseStart,
        expiresAt: addUtcMonths(baseStart, 12),
        ...(input.paymentId !== undefined ? { paymentId: input.paymentId } : {}),
      },
      baseStart,
    );
  });
}

async function assertLowCreditCharges(
  database: ReminderAcc["database"],
  tenantId: ReminderAcc["tenantId"],
  subId: string,
) {
  const [t1, t2, t3] = [
    new Date("2027-01-20T10:00:00.000Z"),
    new Date("2027-01-21T10:00:00.000Z"),
    new Date("2027-01-22T10:00:00.000Z"),
  ];
  await chargeCredits(database, tenantId, { actionKey: "act_1", credits: 250, now: t1 });
  expect(await runLowCreditCheck(database, tenantId, { enabled: true, now: t1 })).toBe(false);
  expect(await readQueuedMessages(database, tenantId)).toEqual([]);
  await chargeCredits(database, tenantId, { actionKey: "act_2", credits: 90, now: t2 });
  expect(await runLowCreditCheck(database, tenantId, { enabled: true, now: t2 })).toBe(true);
  await chargeCredits(database, tenantId, { actionKey: "act_3", credits: 20, now: t3 });
  expect(await runLowCreditCheck(database, tenantId, { enabled: true, now: t3 })).toBe(false);
  expect(await readQueuedMessages(database, tenantId)).toEqual([
    { message_key: `low-credits:${subId}:2027-01-15`, notice: "lowCredits", values: { credits: 60 } },
  ]);
}

test("low-credit notice counts packs, fires at <= threshold, and fires strictly once per credit month", async () => {
  const { database, tenantId } = await openAccount(baseStart);
  const month1End = addUtcMonths(baseStart, 1);
  const { subId } = await seedActiveSubscription(database, tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000003001",
    paymentId: "pay_low_1",
    subscriptionId: "sub_low_1",
    monthlyCredits: 300,
    start: baseStart,
    end: month1End,
  });
  await seedPlanAndPackGrants(database, tenantId, {
    planKey: `${subId}:2027-01-15`,
    planCredits: 300,
    monthEnd: month1End,
    packKey: "pack_low_1",
    packCredits: 100,
  });
  await assertLowCreditCharges(database, tenantId, subId);
  await addSecondCreditMonth(database, tenantId, { subId, month1End, month2End: addUtcMonths(month1End, 1) });
  expect(await runLowCreditCheck(database, tenantId, { enabled: true, now: month1End })).toBe(true);
  expect(await readQueuedMessages(database, tenantId)).toEqual([
    { message_key: `low-credits:${subId}:2027-01-15`, notice: "lowCredits", values: { credits: 60 } },
    { message_key: `low-credits:${subId}:2027-02-15`, notice: "lowCredits", values: { credits: 40 } },
  ]);
}, 30_000);

async function seedSwitchedOffAccount(monthEnd: Date) {
  const switchedOff = await openAccount(baseStart);
  await seedActiveSubscription(switchedOff.database, switchedOff.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000003002",
    paymentId: "pay_off_1",
    subscriptionId: "sub_off_1",
    monthlyCredits: 300,
    start: baseStart,
    end: monthEnd,
  });
  await seedPlanAndPackGrants(switchedOff.database, switchedOff.tenantId, {
    planKey: "plan_off",
    planCredits: 50,
    monthEnd,
    packKey: "pack_frozen",
    packCredits: 200,
    paymentId: "pay_frozen_pack",
  });
  return switchedOff;
}

test("low-credit notice respects switched-off setting, ended access, and frozen packs", async () => {
  const monthEnd = addUtcMonths(baseStart, 1);
  const switchedOff = await seedSwitchedOffAccount(monthEnd);
  const ended = await openAccount(baseStart);
  expect(
    await runLowCreditCheck(switchedOff.database, switchedOff.tenantId, { enabled: false, now: baseStart }),
  ).toBe(false);
  expect(await readQueuedMessages(switchedOff.database, switchedOff.tenantId)).toEqual([]);
  await switchedOff.database.withTenant(switchedOff.tenantId, (tx) =>
    setPaymentFrozen(tx, "pay_frozen_pack", true, baseStart),
  );
  expect(
    await runLowCreditCheck(switchedOff.database, switchedOff.tenantId, { enabled: true, now: baseStart }),
  ).toBe(true);
  const messages = await readQueuedMessages(switchedOff.database, switchedOff.tenantId);
  expect(messages).toHaveLength(1);
  expect(messages[0]?.values).toEqual({ credits: 50 });
  await seedActiveSubscription(ended.database, ended.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000003003",
    paymentId: "pay_ended_1",
    subscriptionId: "sub_ended_1",
    monthlyCredits: 300,
    start: baseStart,
    end: monthEnd,
    endedAt: baseStart,
  });
  expect(await runLowCreditCheck(ended.database, ended.tenantId, { enabled: true, now: baseStart })).toBe(false);
  expect(await readQueuedMessages(ended.database, ended.tenantId)).toEqual([]);
}, 30_000);
