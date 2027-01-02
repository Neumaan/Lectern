import { expect, test } from "vitest";
import type { startDodo } from "../../../../tests/fakes/dodo.ts";
import { addUtcMonths, readWallet, shouldRunCatchUp, utcDateKey, type DailyRunLogger } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  baseTime,
  createMeteredDatabase,
  defaultOpsTenantId,
  makeDailyOps,
  pickAccount,
  runDailyPass,
  seedOverdueHoldAndEmail,
  seedSyncedDailySub,
  setupDailyTestEnv,
} from "./daily-run-fixture.ts";

const openAccount = provisionedAccounts();
type TestAcc = Awaited<ReturnType<typeof openAccount>>;
type DodoFake = Awaited<ReturnType<typeof startDodo>>;

test("runs at most once per UTC date across repeated and concurrent calls and detects catch-up", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  const metered = createMeteredDatabase(database);
  const runDate = utcDateKey(baseTime);
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, baseTime, { hourUtc: 3, minuteUtc: 0 })).toBe(true);
  const [first, second] = await Promise.all([
    runDailyPass({ database: metered, dodo, logger, at: baseTime }),
    runDailyPass({ database: metered, dodo, logger, at: baseTime }),
  ]);
  expect([first.status, second.status].toSorted()).toEqual(["already_ran", "completed"]);
  expect([first.runDate, second.runDate]).toEqual([runDate, runDate]);
  const callsAfterRun = metered.calls;
  expect(callsAfterRun).toBeGreaterThan(0);
  await Promise.resolve();
  expect(metered.calls).toBe(callsAfterRun);
  const laterSameDay = new Date("2027-02-01T14:00:00.000Z");
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, laterSameDay, { hourUtc: 3, minuteUtc: 0 })).toBe(
    false,
  );
  expect(await runDailyPass({ database, dodo, logger, at: laterSameDay })).toEqual({
    status: "already_ran",
    runDate,
  });
  const [row] = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "SELECT completed_at IS NOT NULL AS done, findings_count::int AS findings_count FROM app.billing_runs",
    ),
  );
  expect(row).toEqual({ done: true, findings_count: 0 });
}, 30_000);

function injectRefundAndDisputeRecords(dodo: DodoFake) {
  const refundPay = dodo.records.payments.get("pay_lost_refund");
  if (refundPay === undefined) throw new Error("Expected pay_lost_refund");
  dodo.records.payments.set("pay_lost_refund", {
    ...refundPay,
    refunds: [{ refund_id: "ref_lost_1", amount: 1500, status: "succeeded", is_partial: false }],
  });
  const disputePay = dodo.records.payments.get("pay_lost_dispute");
  if (disputePay === undefined) throw new Error("Expected pay_lost_dispute");
  dodo.records.payments.set("pay_lost_dispute", {
    ...disputePay,
    disputes: [{ dispute_id: "dsp_lost_1", amount: "1500", dispute_status: "dispute_opened" }],
  });
}

async function seedRepairScenario(dodo: DodoFake, accounts: readonly [TestAcc, TestAcc, TestAcc, TestAcc]) {
  const [firstAcc, refundAcc, disputeAcc, graceAcc] = accounts;
  const db = firstAcc.database;
  const jan15 = new Date("2027-01-15T09:00:00.000Z");
  const dec20 = new Date("2026-12-20T09:00:00.000Z");
  const ops = makeDailyOps(db, dodo, jan15);
  const seed = (acc: TestAcc, input: { n: number; tag: string; start: Date; end?: Date; sync?: boolean }) =>
    seedSyncedDailySub(
      { database: db, dodo, ops },
      {
        tenantId: acc.tenantId,
        requestKey: `0199f0c0-0000-7000-8000-00000000100${input.n}`,
        customerId: `cus_${input.tag}`,
        subId: `sub_${input.tag}`,
        payId: `pay_${input.tag}`,
        start: input.start,
        ...(input.end === undefined ? {} : { end: input.end }),
        ...(input.sync === undefined ? {} : { sync: input.sync }),
      },
    );
  const firstOrderId = await seed(firstAcc, {
    n: 1,
    tag: "lost_first",
    start: new Date("2027-02-01T09:00:00.000Z"),
    sync: false,
  });
  await seed(refundAcc, { n: 2, tag: "lost_refund", start: jan15 });
  await seed(disputeAcc, { n: 3, tag: "lost_dispute", start: jan15 });
  injectRefundAndDisputeRecords(dodo);
  await seed(graceAcc, { n: 4, tag: "expired_grace", start: dec20, end: addUtcMonths(dec20, 1) });
  await seedOverdueHoldAndEmail(db, graceAcc.tenantId, jan15);
  return { firstOrderId };
}

async function assertRepairOutcomes(
  db: TestAcc["database"],
  dodo: DodoFake,
  ids: {
    firstTenant: TestAcc["tenantId"];
    firstOrderId: string;
    refundTenant: TestAcc["tenantId"];
    disputeTenant: TestAcc["tenantId"];
    graceTenant: TestAcc["tenantId"];
    runAt: Date;
  },
) {
  const [firstOrder] = await db.withTenant(ids.firstTenant, (tx) =>
    tx.execute("SELECT status FROM app.billing_orders WHERE id = $1", [ids.firstOrderId]),
  );
  expect(firstOrder?.["status"]).toBe("paid");
  expect((await db.withTenant(ids.firstTenant, (tx) => readWallet(tx, ids.runAt))).available).toBe(300);
  const [refundRow] = await db.withTenant(ids.refundTenant, (tx) =>
    tx.execute("SELECT refund_status FROM app.payments WHERE dodo_payment_id = 'pay_lost_refund'"),
  );
  const [disputeRow] = await db.withTenant(ids.disputeTenant, (tx) =>
    tx.execute("SELECT dispute_status FROM app.payments WHERE dodo_payment_id = 'pay_lost_dispute'"),
  );
  expect([refundRow?.["refund_status"], disputeRow?.["dispute_status"]]).toEqual(["full", "dispute_opened"]);
  expect(dodo.records.subscriptions.get("sub_expired_grace")?.status).toBe("cancelled");
  const [graceSub] = await db.withTenant(ids.graceTenant, (tx) =>
    tx.execute(
      "SELECT dodo_status, ended_at IS NOT NULL AS ended FROM app.subscriptions WHERE dodo_subscription_id = 'sub_expired_grace'",
    ),
  );
  const [holdAfter] = await db.withTenant(ids.graceTenant, (tx) =>
    tx.execute("SELECT status FROM app.credit_holds WHERE action_key = 'act_overdue'"),
  );
  expect([graceSub, holdAfter?.["status"]]).toEqual([{ dodo_status: "cancelled", ended: true }, "released"]);
  const mismatches = await db.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute("SELECT kind, dodo_reference FROM app.billing_mismatches"),
  );
  expect(mismatches).toEqual([{ kind: "unknown_purchase", dodo_reference: "pay_unmatched_daily" }]);
}

async function runRepairPass(
  ctx: { db: TestAcc["database"]; dodo: DodoFake; logger: DailyRunLogger },
  runAt: Date,
  graceTenantId: TestAcc["tenantId"],
) {
  const { db, dodo, logger } = ctx;
  const deliveredTenants: string[] = [];
  const findingsReported: number[] = [];
  const result = await runDailyPass(
    { database: db, dodo, logger, at: runAt },
    {
      graceDays: 7,
      listRecentRefunds: () => Promise.resolve(["pay_lost_refund", "pay_unmatched_daily"]),
      listRecentDisputes: () => Promise.resolve(["pay_lost_dispute"]),
      deliverNotices: async (tenantId) => {
        deliveredTenants.push(tenantId);
        await db.withTenant(tenantId, (tx) =>
          tx.execute(
            `UPDATE app.email_messages SET status = 'sent', settled_at = $1::timestamptz WHERE tenant_id = app.current_tenant_id() AND status = 'pending'`,
            [runAt],
          ),
        );
      },
      onNewFindings: (count) => {
        findingsReported.push(count);
      },
    },
  );
  expect(result).toMatchObject({
    status: "completed",
    failedTenants: 0,
    endedSubscriptions: 1,
    releasedHolds: 1,
    findingsCount: 1,
  });
  expect(findingsReported).toEqual([1]);
  expect(deliveredTenants).toContain(graceTenantId);
}

test("repairs lost first-payment, refund, and dispute events, cancels expired grace, releases holds, and delivers email", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 4);
  const firstAcc = pickAccount(accounts, 0);
  const refundAcc = pickAccount(accounts, 1);
  const disputeAcc = pickAccount(accounts, 2);
  const graceAcc = pickAccount(accounts, 3);
  const db = firstAcc.database;
  const runAt = new Date("2027-02-02T03:00:00.000Z");
  const { firstOrderId } = await seedRepairScenario(dodo, [firstAcc, refundAcc, disputeAcc, graceAcc]);
  const dueRows = await db.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute("SELECT * FROM app.list_due_billing_tenants($1::timestamptz, $2::timestamptz, $3::integer)", [
      runAt,
      new Date(runAt.getTime() - 3 * 86_400_000),
      50,
    ]),
  );
  expect(dueRows.length).toBeGreaterThanOrEqual(2);
  expect(Object.keys(dueRows[0] ?? {})).toEqual(["tenant_id"]);
  await runRepairPass({ db, dodo, logger }, runAt, graceAcc.tenantId);
  await assertRepairOutcomes(db, dodo, {
    firstTenant: firstAcc.tenantId,
    firstOrderId,
    refundTenant: refundAcc.tenantId,
    disputeTenant: disputeAcc.tenantId,
    graceTenant: graceAcc.tenantId,
    runAt,
  });
}, 30_000);

function listIsolatedPayments(dodo: DodoFake, customerId: string, healthyOrderId: string, healthyTenant: string) {
  if (customerId === "cus_fail_batch") return Promise.reject(new Error("Synthetic Dodo failure for one tenant"));
  const p = dodo.records.payments.get("pay_ok_batch");
  if (p === undefined) return Promise.resolve([]);
  return Promise.resolve([
    {
      paymentId: p.payment_id,
      subscriptionId: p.subscription_id ?? undefined,
      productId: p.product_cart?.[0]?.product_id,
      totalCents: p.total_amount,
      taxCents: p.tax,
      currency: p.currency,
      status: p.status,
      chargedAt: new Date(p.created_at),
      reference: { orderId: healthyOrderId, tenantId: healthyTenant },
      refunds: [],
      disputes: [],
    },
  ]);
}

async function seedBatchSubs(
  ctx: { db: TestAcc["database"]; dodo: DodoFake },
  pair: { failingAcc: TestAcc; healthyAcc: TestAcc },
  start: Date,
) {
  const { db, dodo } = ctx;
  const { failingAcc, healthyAcc } = pair;
  const ops = makeDailyOps(db, dodo, start);
  const seed = (acc: TestAcc, n: number, tag: string) =>
    seedSyncedDailySub(
      { database: db, dodo, ops },
      {
        tenantId: acc.tenantId,
        requestKey: `0199f0c0-0000-7000-8000-00000000200${n}`,
        customerId: `cus_${tag}`,
        subId: `sub_${tag}`,
        payId: `pay_${tag}`,
        start,
        sync: false,
      },
    );
  await seed(failingAcc, 1, "fail_batch");
  return seed(healthyAcc, 2, "ok_batch");
}

test("one failing tenant does not stop other tenants in the batch", async () => {
  const { accounts, dodo, logger, entries } = await setupDailyTestEnv(openAccount, 2);
  const failingAcc = pickAccount(accounts, 0);
  const healthyAcc = pickAccount(accounts, 1);
  const db = failingAcc.database;
  const runAt = new Date("2027-02-03T03:00:00.000Z");
  const feb02 = new Date("2027-02-02T09:00:00.000Z");
  const healthyOrderId = await seedBatchSubs({ db, dodo }, { failingAcc, healthyAcc }, feb02);
  const result = await runDailyPass(
    { database: db, dodo, logger, at: runAt },
    {
      batchSize: 1,
      listCustomerPayments: (customerId) =>
        listIsolatedPayments(dodo, customerId, healthyOrderId, healthyAcc.tenantId),
    },
  );
  expect(result.status).toBe("completed");
  if (result.status !== "completed") return;
  expect(result.failedTenants).toBe(1);
  expect(result.processedTenants).toBeGreaterThanOrEqual(1);
  expect(entries.some((e) => e.level === "warn")).toBe(true);
  const [healthyOrder] = await db.withTenant(healthyAcc.tenantId, (tx) =>
    tx.execute("SELECT status FROM app.billing_orders WHERE id = $1", [healthyOrderId]),
  );
  expect(healthyOrder?.["status"]).toBe("paid");
}, 30_000);
