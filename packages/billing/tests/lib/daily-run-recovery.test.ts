import type { TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { runDailyBillingPass, shouldRunCatchUp, utcDateKey } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  baseTime,
  createTestLogger,
  defaultOpsTenantId,
  makeDailyOps,
  pickAccount,
  runDailyPass,
  seedSyncedDailySub,
  setupDailyTestEnv,
} from "./daily-run-fixture.ts";

const openAccount = provisionedAccounts();

test("default refund and dispute listing sends created_at_gte query to Dodo", async () => {
  const { database } = await openAccount(baseTime);
  const paths: string[] = [];
  const server = createLocalHttpServerHarness();
  const apiBaseUrl = await server.start((req, res) => {
    paths.push(req.url ?? "/");
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ items: [] }));
  });
  onTestFinished(() => server.close());
  const { logger } = createTestLogger();
  const runAt = new Date("2027-02-04T03:00:00.000Z");
  await runDailyBillingPass(
    {
      database,
      operationsTenantId: defaultOpsTenantId,
      dodo: {
        apiBaseUrl,
        apiKey: "offline-test",
        checkoutOrigin: "https://checkout.dodopayments.com",
        deadlineMs: 2_000,
        maxAttempts: 1,
        baseBackoffMs: 10,
        maxBackoffMs: 50,
      },
      deadlineMs: 2_000,
      now: () => runAt,
      logger,
    },
    runAt,
  );
  expect(paths.some((p) => p.startsWith("/refunds?created_at_gte="))).toBe(true);
  expect(paths.some((p) => p.startsWith("/disputes?created_at_gte="))).toBe(true);
}, 30_000);

test("interrupted run with NULL completed_at triggers catch-up and resumes", async () => {
  const { database } = await openAccount(baseTime);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { logger } = createTestLogger();
  const interruptedDay = new Date("2027-02-09T03:00:00.000Z");
  const runDate = utcDateKey(interruptedDay);
  await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "INSERT INTO app.billing_runs (tenant_id, run_date, started_at) VALUES (app.current_tenant_id(), $1::date, $2::timestamptz)",
      [runDate, interruptedDay],
    ),
  );
  const laterToday = new Date("2027-02-09T12:00:00.000Z");
  const schedule = { hourUtc: 3, minuteUtc: 0 };
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, laterToday, schedule)).toBe(true);
  expect(
    await shouldRunCatchUp(database, defaultOpsTenantId, new Date("2027-02-10T01:00:00.000Z"), schedule),
  ).toBe(true);
  const resumed = await runDailyPass({ database, dodo, logger, at: laterToday });
  expect(resumed.status).toBe("completed");
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, laterToday, schedule)).toBe(false);
  const [row] = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "SELECT completed_at IS NOT NULL AS done, lease_until IS NULL AS unlocked FROM app.billing_runs WHERE run_date = $1::date",
      [runDate],
    ),
  );
  expect(row).toEqual({ done: true, unlocked: true });
}, 30_000);

test("failed refund or dispute list leaves completed_at NULL so next run retries", async () => {
  const { database } = await openAccount(baseTime);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { logger, entries } = createTestLogger();
  const runAt = new Date("2027-02-05T03:00:00.000Z");
  const incomplete = await runDailyPass(
    { database, dodo, logger, at: runAt },
    { listRecentRefunds: () => Promise.reject(new Error("Refunds endpoint unavailable")) },
  );
  expect(incomplete).toMatchObject({ status: "completed", reversalsIncomplete: true });
  expect(entries.some((e) => e.level === "warn" && e.message?.includes("incomplete reversal"))).toBe(true);
  const [beforeRetry] = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `SELECT completed_at IS NULL AS pending, last_cursor_at IS NOT NULL AS has_cursor,
          lease_until IS NULL AS unlocked FROM app.billing_runs WHERE run_date = $1::date`,
      [utcDateKey(runAt)],
    ),
  );
  expect(beforeRetry).toEqual({ pending: true, has_cursor: true, unlocked: true });
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, runAt, { hourUtc: 3, minuteUtc: 0 })).toBe(true);
  const retried = await runDailyPass(
    { database, dodo, logger, at: runAt },
    { now: () => new Date(runAt.getTime() + 60_000) },
  );
  expect(retried.status).toBe("completed");
  if (retried.status === "completed") expect(retried.reversalsIncomplete).toBeUndefined();
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, runAt, { hourUtc: 3, minuteUtc: 0 })).toBe(false);
}, 30_000);

type DailyTestAccount = Awaited<ReturnType<typeof openAccount>>;

async function seedHealthyAccounts(
  db: DailyTestAccount["database"],
  dodo: Awaited<ReturnType<typeof startDodo>>,
  accounts: readonly DailyTestAccount[],
) {
  const ops = makeDailyOps(db, dodo, baseTime);
  for (const [index, acc] of accounts.entries()) {
    const idx = index + 1;
    await seedSyncedDailySub(
      { database: db, dodo, ops },
      {
        tenantId: acc.tenantId,
        requestKey: `0199f0c0-0000-7000-8000-00000000300${idx}`,
        customerId: `cus_healthy_${idx}`,
        subId: `sub_healthy_${idx}`,
        payId: `pay_healthy_${idx}`,
        start: baseTime,
      },
    );
  }
}

test("paginates through all due tenants including healthy active subscribers for syncPriceChanges", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 3);
  const db = pickAccount(accounts, 0).database;
  const runAt = new Date("2027-02-06T03:00:00.000Z");
  await seedHealthyAccounts(db, dodo, accounts);
  const priceChecked: TenantId[] = [];
  const result = await runDailyPass(
    { database: db, dodo, logger, at: runAt },
    {
      batchSize: 1,
      syncPriceChanges: (tenantId) => {
        priceChecked.push(tenantId);
        return Promise.resolve();
      },
    },
  );
  expect(result).toMatchObject({ status: "completed", syncedSubscriptions: 0, failedTenants: 0 });
  for (const acc of accounts) expect(priceChecked).toContain(acc.tenantId);
}, 30_000);
