import type { MigrationExecutor } from "@acme/db";
import { createPgliteMigrationExecutor, createPglitePoolHarness } from "../../../tests/fakes/pglite-pool.ts";
import type { CliDeps } from "../cli.ts";

// PGlite sessions run as its built-in superuser, so the reported role is "postgres".
export function pgliteExecutor(onClose: () => void): MigrationExecutor {
  const { executor } = createPgliteMigrationExecutor();
  return {
    ...executor,
    async close() {
      onClose();
      await executor.close();
    },
  };
}

export const parseLine = (line: string): unknown => JSON.parse(line);

export const productionEnv = {
  APP_DATABASE_URL: "postgresql://u:p@db.internal/slides_production",
  MIGRATION_DATABASE_URL: "postgresql://u:p@db.internal/slides_production",
  DB_CONNECT_TIMEOUT_MS: "3000",
  DB_IDLE_TIMEOUT_MS: "10000",
  DB_STATEMENT_TIMEOUT_MS: "5000",
  DB_MAX_CONNECTIONS: "4",
  MIGRATION_LOCK_KEY: "424242",
  MIGRATION_LOCK_TIMEOUT_MS: "15000",
  MIGRATION_LOCK_RETRY_MS: "500",
};

export const noAttributes = {
  superuser: false,
  createRole: false,
  createDb: false,
  bypassRls: false,
  replication: false,
};

export async function runtimePool(role: "postgres" | "slides_app") {
  const harness = createPglitePoolHarness();
  await harness.query("CREATE SCHEMA app; CREATE TABLE app.schema_migrations (name text PRIMARY KEY)");
  if (role === "slides_app") {
    await harness.query("CREATE ROLE slides_app LOGIN; GRANT USAGE ON SCHEMA app TO slides_app");
    await harness.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC; SET ROLE slides_app");
  }
  const opened: string[] = [];
  let ended = 0;
  const deps: CliDeps = {
    env: { APP_PROFILE: "local" },
    createRuntimePool: (settings) => {
      opened.push(new URL(settings.appUrl).username);
      const end = async () => {
        ended += 1;
        await harness.close();
      };
      return { ...harness.pool, end };
    },
  };
  return { deps, opened, ended: () => ended };
}
