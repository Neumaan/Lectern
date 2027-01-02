import { expect, test } from "vitest";
import { provisionedAccounts } from "../account-fixture.ts";
import { baseTime, pickAccount, runDailyPass, setupDailyTestEnv } from "./daily-run-fixture.ts";

const openAccount = provisionedAccounts();

test("logs Error name and omits raw message secrets when listRecentRefunds fails", async () => {
  const { accounts, dodo, logger, entries } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  const secret = "secret-token-xyz-987";
  await runDailyPass(
    { database, dodo, logger, at: baseTime },
    { listRecentRefunds: () => Promise.reject(new Error(`Boom ${secret}`)) },
  );
  const refundLog = entries.find((e) => e.message === "Daily billing refund list failed");
  expect(refundLog?.meta["errCode"]).toBe("Error");
  expect(JSON.stringify(entries)).not.toContain(secret);
}, 30_000);

test("logs error code property without leaking message when listRecentDisputes throws coded Error", async () => {
  const { accounts, dodo, logger, entries } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  const secret = ["sk", "test", "canary", "value"].join("_");
  const coded = Object.assign(new Error(`Denied ${secret}`), { code: "DODO_TIMEOUT" });
  await runDailyPass(
    { database, dodo, logger, at: baseTime },
    { listRecentDisputes: () => Promise.reject(coded) },
  );
  const disputeLog = entries.find((e) => e.message === "Daily billing dispute list failed");
  expect(disputeLog?.meta["errCode"]).toBe("DODO_TIMEOUT");
  expect(JSON.stringify(entries)).not.toContain(secret);
}, 30_000);

test("logs UNKNOWN_ERROR without leaking non-Error thrown strings", async () => {
  const { accounts, dodo, logger, entries } = await setupDailyTestEnv(openAccount, 1);
  const { database } = pickAccount(accounts, 0);
  const secret = "raw-db-password-leak";
  await runDailyPass(
    { database, dodo, logger, at: baseTime },
    { listRecentRefunds: () => Promise.reject(secret) },
  );
  const refundLog = entries.find((e) => e.message === "Daily billing refund list failed");
  expect(refundLog?.meta["errCode"]).toBe("UNKNOWN_ERROR");
  expect(JSON.stringify(entries)).not.toContain(secret);
}, 30_000);
