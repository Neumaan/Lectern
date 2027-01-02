import type { TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import { runDailyBillingPass, type DailyRunOptions } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  baseTime,
  defaultOpsTenantId,
  pickAccount,
  seedOverdueHoldAndEmail,
  setupDailyTestEnv,
} from "./daily-run-fixture.ts";

const openAccount = provisionedAccounts();
const jan15 = new Date("2027-01-15T09:00:00.000Z");

function runTenantHooksPass(
  options: Pick<DailyRunOptions, "database" | "dodo" | "logger" | "deliverNotices" | "retryStoppedBans">,
  at: Date,
) {
  return runDailyBillingPass(
    {
      ...options,
      operationsTenantId: defaultOpsTenantId,
      deadlineMs: 5_000,
      now: () => at,
      listRecentRefunds: () => Promise.resolve([]),
      listRecentDisputes: () => Promise.resolve([]),
    },
    at,
  );
}

test("releases overdue hold, invokes retryStoppedBans, and delivers waiting notices for a due tenant", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 1);
  const { tenantId, database } = pickAccount(accounts, 0);
  await seedOverdueHoldAndEmail(database, tenantId, jan15);
  const retriedBans: { tenantId: TenantId; at: string }[] = [];
  const delivered: TenantId[] = [];
  const result = await runTenantHooksPass(
    {
      database,
      dodo: dodo.options,
      logger,
      retryStoppedBans: (id, at) => {
        retriedBans.push({ tenantId: id, at: at.toISOString() });
        return Promise.resolve();
      },
      deliverNotices: (id) => {
        delivered.push(id);
        return Promise.resolve();
      },
    },
    baseTime,
  );
  expect(result).toMatchObject({
    status: "completed",
    processedTenants: 1,
    failedTenants: 0,
    releasedHolds: 1,
  });
  expect(retriedBans).toEqual([{ tenantId, at: baseTime.toISOString() }]);
  expect(delivered).toEqual([tenantId]);
  const [holdRow] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT status FROM app.credit_holds WHERE action_key = 'act_overdue'"),
  );
  expect(holdRow?.["status"]).toBe("released");
}, 30_000);

test("skips deliverNotices when email next_attempt_at is in the future while still releasing holds and retrying bans", async () => {
  const { accounts, dodo, logger } = await setupDailyTestEnv(openAccount, 1);
  const { tenantId, database } = pickAccount(accounts, 0);
  const runAt = new Date("2027-02-02T03:00:00.000Z");
  await seedOverdueHoldAndEmail(database, tenantId, jan15);
  await database.withTenant(tenantId, (tx) =>
    tx.execute(
      `UPDATE app.email_messages SET next_attempt_at = '2027-02-05T00:00:00.000Z'::timestamptz
        WHERE tenant_id = app.current_tenant_id() AND message_key = 'notice_waiting_1'`,
    ),
  );
  const retriedBans: TenantId[] = [];
  const delivered: TenantId[] = [];
  const result = await runTenantHooksPass(
    {
      database,
      dodo: dodo.options,
      logger,
      retryStoppedBans: (id) => {
        retriedBans.push(id);
        return Promise.resolve();
      },
      deliverNotices: (id) => {
        delivered.push(id);
        return Promise.resolve();
      },
    },
    runAt,
  );
  expect(result).toMatchObject({ status: "completed", releasedHolds: 1, failedTenants: 0 });
  expect(retriedBans).toContain(tenantId);
  expect(delivered).not.toContain(tenantId);
}, 30_000);
