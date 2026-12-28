import { createDatabase, loadWorkspaceMigrations, parseDatabaseEnv, runMigrations, type Database } from "@acme/db";
import { createLogger } from "@acme/logger";
import { createPglitePoolHarness } from "./pglite-pool.ts";

export async function createMigratedPgliteDatabase({ useRuntimeRole = false } = {}): Promise<Database> {
  const harness = createPglitePoolHarness();
  if (useRuntimeRole) await harness.query("CREATE ROLE slides_app LOGIN");
  const migrations = await loadWorkspaceMigrations("production");
  await runMigrations(
    {
      logger: createLogger(),
      inTransaction: async (sql, values, followUp) => {
        await harness.query("BEGIN");
        await harness.query(sql, values);
        if (followUp) await harness.query(followUp.sql, followUp.values);
        await harness.query("COMMIT");
      },
      outsideTransaction: (sql) => harness.query(sql).then(() => undefined),
      query: (sql, values) => harness.query(sql, values),
      close: () => Promise.resolve(),
    },
    migrations,
    parseDatabaseEnv({ APP_PROFILE: "local" }).migrationLock,
  );
  if (useRuntimeRole) await harness.query("GRANT USAGE ON SCHEMA app TO slides_app; SET ROLE slides_app");
  return createDatabase(
    {
      profile: "local",
      appUrl: "postgresql://slides_app:pass@127.0.0.1:5432/slides",
      connectTimeoutMs: 1000,
      idleTimeoutMs: 1000,
      statementTimeoutMs: 5000,
      maxConnections: 2,
    },
    harness.pool,
  );
}
