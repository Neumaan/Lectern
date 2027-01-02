import { expect, test } from "vitest";
import { grantCredits, setPaymentFrozen } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  baseStart,
  chargeCredits,
  findGrantId,
  readQueuedMessages,
  runPackReminders,
} from "./reminders-fixture.ts";

const openAccount = provisionedAccounts();
type TestDb = Awaited<ReturnType<typeof openAccount>>["database"];
type TestTenant = Awaited<ReturnType<typeof openAccount>>["tenantId"];

async function seedPackGrant(
  database: TestDb,
  tenantId: TestTenant,
  grant: { key: string; credits: number; expiresAt: Date },
) {
  const { key, credits, expiresAt } = grant;
  await database.withTenant(tenantId, (tx) =>
    grantCredits(tx, { source: "pack", key, credits, startsAt: baseStart, expiresAt }, baseStart),
  );
  return findGrantId(database, tenantId, "pack", key);
}

test("pack expiry reminders fire on day 14 and day 3 with exact remaining amount and date", async () => {
  const { database, tenantId } = await openAccount(baseStart);
  const expiresAt = new Date("2027-02-15T03:00:00.000Z");
  const grantId = await seedPackGrant(database, tenantId, {
    key: "pack_exp_main",
    credits: 500,
    expiresAt,
  });
  const day14 = new Date("2027-02-01T03:00:00.000Z");
  const runAt = (now: string, queueAt?: Date) =>
    runPackReminders(database, tenantId, {
      enabled: true,
      now: new Date(now),
      ...(queueAt === undefined ? {} : { queueAt }),
    });
  expect(await runAt("2027-01-31T03:00:00.000Z")).toBe(0);
  expect(await runAt("2027-02-01T03:00:00.000Z")).toBe(1);
  expect(await runAt("2027-02-01T12:00:00.000Z", day14)).toBe(0);
  await chargeCredits(database, tenantId, {
    actionKey: "act_pack_spend",
    credits: 120,
    now: new Date("2027-02-10T03:00:00.000Z"),
  });
  expect(await runAt("2027-02-12T03:00:00.000Z")).toBe(1);
  expect(await readQueuedMessages(database, tenantId)).toEqual([
    {
      message_key: `pack-expiring:${grantId}:14`,
      notice: "packExpiring",
      values: { credits: 500, expiryDate: "2027-02-15" },
    },
    {
      message_key: `pack-expiring:${grantId}:3`,
      notice: "packExpiring",
      values: { credits: 380, expiryDate: "2027-02-15" },
    },
  ]);
}, 30_000);

async function seedFilteredPackGrants(database: TestDb, tenantId: TestTenant, runAt: Date, expiresIn3Days: Date) {
  const entries = [
    { source: "pack" as const, key: "pack_spent", credits: 50, expiresAt: new Date("2027-02-14T03:00:00.000Z") },
    {
      source: "pack" as const,
      key: "pack_frozen",
      credits: 100,
      expiresAt: expiresIn3Days,
      paymentId: "pay_exp_frozen",
    },
    { source: "pack" as const, key: "pack_already_expired", credits: 100, expiresAt: runAt },
    { source: "plan" as const, key: "plan_not_pack", credits: 100, expiresAt: expiresIn3Days },
    { source: "pack" as const, key: "pack_valid", credits: 75, expiresAt: expiresIn3Days },
  ];
  await database.withTenant(tenantId, async (tx) => {
    for (const entry of entries) await grantCredits(tx, { ...entry, startsAt: baseStart }, baseStart);
    await setPaymentFrozen(tx, "pay_exp_frozen", true, baseStart);
  });
}

test("pack expiry reminders skip empty, frozen, expired, non-pack grants and disabled switch", async () => {
  const { database, tenantId } = await openAccount(baseStart);
  const runAt = new Date("2027-02-12T03:00:00.000Z");
  await seedFilteredPackGrants(database, tenantId, runAt, new Date("2027-02-15T03:00:00.000Z"));
  await chargeCredits(database, tenantId, { actionKey: "act_drain_pack", credits: 50, now: runAt });
  const validGrantId = await findGrantId(database, tenantId, "pack", "pack_valid");
  expect(await runPackReminders(database, tenantId, { enabled: false, now: runAt })).toBe(0);
  expect(await runPackReminders(database, tenantId, { enabled: true, now: runAt })).toBe(1);
  expect(await readQueuedMessages(database, tenantId)).toEqual([
    {
      message_key: `pack-expiring:${validGrantId}:3`,
      notice: "packExpiring",
      values: { credits: 75, expiryDate: "2027-02-15" },
    },
  ]);
}, 30_000);

test("missed daily run queues only the single most urgent reminder, not a backlog", async () => {
  const { database, tenantId } = await openAccount(baseStart);
  const grantId = await seedPackGrant(database, tenantId, {
    key: "pack_missed_run",
    credits: 200,
    expiresAt: new Date("2027-02-15T03:00:00.000Z"),
  });
  expect(
    await runPackReminders(database, tenantId, { enabled: true, now: new Date("2027-02-13T03:00:00.000Z") }),
  ).toBe(1);
  expect(
    await runPackReminders(database, tenantId, { enabled: true, now: new Date("2027-02-14T03:00:00.000Z") }),
  ).toBe(0);
  expect(await readQueuedMessages(database, tenantId)).toEqual([
    {
      message_key: `pack-expiring:${grantId}:3`,
      notice: "packExpiring",
      values: { credits: 200, expiryDate: "2027-02-15" },
    },
  ]);
}, 30_000);
