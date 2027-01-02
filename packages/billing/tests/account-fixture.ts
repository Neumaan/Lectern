import { createDatabase, parseAppDatabaseEnv, provisionAccount, type DatabasePool } from "@acme/db";
import { afterAll, beforeAll } from "vitest";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";

/** Migrates one database per test file. Returns a function that adds an account to it, as the application role. */
export function provisionedAccounts() {
  let pool: DatabasePool;
  let accounts = 0;
  beforeAll(async () => {
    pool = await createMigratedPglitePool({ useRuntimeRole: true });
  }, 60_000);
  afterAll(() => pool.end());
  return async (now: Date) => {
    accounts += 1;
    const label = `account${accounts}`;
    const identity = { provider: "clerk" as const, subject: label };
    const { tenantId } = await provisionAccount(pool, { ...identity, settings: {}, now });
    return { tenantId, label, database: createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool) };
  };
}
