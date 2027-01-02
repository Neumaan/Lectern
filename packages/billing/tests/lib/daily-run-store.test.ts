import { expect, test } from "vitest";
import { shouldRunCatchUp, utcDateKey } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  baseTime,
  defaultOpsTenantId,
  pickAccount,
  runDailyPass,
  setupDailyTestEnv,
} from "./daily-run-fixture.ts";

const openAccount = provisionedAccounts();
const schedule = { hourUtc: 6, minuteUtc: 0 };

test("utcDateKey formats calendar dates strictly in UTC", () => {
  expect(utcDateKey(new Date("2027-01-01T00:00:00.000Z"))).toBe("2027-01-01");
  expect(utcDateKey(new Date("2027-01-01T23:59:59.999Z"))).toBe("2027-01-01");
  expect(utcDateKey(new Date("2027-12-31T23:59:59.000Z"))).toBe("2027-12-31");
});

test("shouldRunCatchUp checks missed yesterday runs only after at least one run exists", async () => {
  const { accounts } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, baseTime, schedule)).toBe(false);
  await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.billing_runs (tenant_id, run_date, started_at, completed_at)
        VALUES (app.current_tenant_id(), '2027-01-30'::date, '2027-01-30T06:00:00.000Z', '2027-01-30T06:01:00.000Z')`,
    ),
  );
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, baseTime, schedule)).toBe(true);
  await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.billing_runs (tenant_id, run_date, started_at, completed_at)
        VALUES (app.current_tenant_id(), '2027-01-31'::date, '2027-01-31T06:00:00.000Z', '2027-01-31T06:01:00.000Z')`,
    ),
  );
  expect(await shouldRunCatchUp(database, defaultOpsTenantId, baseTime, schedule)).toBe(false);
}, 30_000);

test("incomplete reversal sync leaves completed_at null and clears lease for same-day retry", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  const runDate = utcDateKey(baseTime);
  const first = await runDailyPass(
    { database, dodo, logger, at: baseTime },
    { listRecentRefunds: () => Promise.reject(new Error("Temporary Dodo outage")) },
  );
  expect(first.status).toBe("completed");
  if (first.status !== "completed") return;
  expect(first.reversalsIncomplete).toBe(true);
  const [afterFail] = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "SELECT completed_at, lease_until FROM app.billing_runs WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date",
      [runDate],
    ),
  );
  expect(afterFail).toEqual({ completed_at: null, lease_until: null });
  const retry = await runDailyPass({ database, dodo, logger, at: baseTime });
  expect(retry.status).toBe("completed");
  if (retry.status !== "completed") return;
  expect(retry.reversalsIncomplete).toBeUndefined();
  const [afterRetry] = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      "SELECT completed_at IS NOT NULL AS done, lease_until FROM app.billing_runs WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date",
      [runDate],
    ),
  );
  expect(afterRetry).toEqual({ done: true, lease_until: null });
}, 30_000);
