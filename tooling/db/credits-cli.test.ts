import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../tests/fakes/runtime-config-harness.ts";
import { runCreditsCli } from "./credits-cli.ts";

const now = new Date("2027-01-10T09:00:00.000Z");
const expiry = "2027-04-10T09:00:00.000Z";
const env = { APP_PROFILE: "local" };

async function setup() {
  const pool = await createMigratedPglitePool();
  onTestFinished(() => pool.end());
  const db = createDatabase(parseAppDatabaseEnv(env), pool);
  const account = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_credits_cli",
    settings: {},
    now,
  });
  const output: string[] = [];
  const options = {
    env,
    now: () => now,
    openDatabase: (settings: { appUrl: string; migrationUrl: string }) => {
      expect(settings.appUrl).toBe(settings.migrationUrl);
      return { ...db, close: () => Promise.resolve() };
    },
    write: (message: string) => output.push(message),
  };
  return { db, tenantId: account.tenantId, output, options };
}

test("adds credits once with operator, time and reason, and refuses removing too many", async () => {
  const previousExitCode = process.exitCode;
  onTestFinished(() => {
    process.exitCode = previousExitCode;
  });
  const { db, tenantId, output, options } = await setup();
  const addArgs = [tenantId, "50", "corr-1", "owner", "Billing mistake", expiry];
  await runCreditsCli(addArgs, options);
  await runCreditsCli(addArgs, options);
  await runCreditsCli([tenantId, "-80", "corr-2", "owner", "Over-removal"], options);
  expect(process.exitCode).toBe(1);

  const entries = await db.withTenant(tenantId, (tx) =>
    tx.execute("SELECT amount::int AS amount, operator, reason, correction_key FROM app.credit_entries"),
  );
  expect(entries).toEqual([
    { amount: 50, operator: "owner", reason: "Billing mistake", correction_key: "corr-1" },
  ]);
  expect(output).toEqual([
    "Credits corrected.\n",
    "Correction already applied.\n",
    "Refused: 50 credits available, 80 needed.\n",
  ]);
}, 30_000);

test("rejects missing expiry on positive credits and blank reasons before opening the database", async () => {
  const tenant = "0199f0c0-0000-7000-8000-000000000001";
  const failOpen = () => {
    throw new Error("Opened database before validating command.");
  };
  await expect(
    runCreditsCli([tenant, "10", "k1", "owner", "Goodwill"], { env, openDatabase: failOpen }),
  ).rejects.toThrow("Invalid correction arguments: expiresAt");
  await expect(
    runCreditsCli([tenant, "-5", "k2", "owner", "   "], { env, openDatabase: failOpen }),
  ).rejects.toThrow("Invalid correction arguments: reason");
  await expect(
    runCreditsCli([tenant, "10", "k3", "owner", "Past expiry", "2026-01-01T00:00:00.000Z"], {
      env,
      now: () => now,
      openDatabase: failOpen,
    }),
  ).rejects.toThrow("Invalid correction arguments: expiresAt");
  await expect(
    runCreditsCli([tenant, "-5", "k4", "owner", "Unexpected expiry", expiry], {
      env,
      now: () => now,
      openDatabase: failOpen,
    }),
  ).rejects.toThrow("Invalid correction arguments: expiresAt");
});
