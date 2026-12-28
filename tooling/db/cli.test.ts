import { MigrationFailure, MigrationLockTimeoutFailure, type MigrationExecutor } from "@acme/db";
import { expect, onTestFinished, test, vi } from "vitest";
import { createPgliteMigrationExecutor, createPglitePoolHarness } from "../../tests/fakes/pglite-pool.ts";
import { createStalledPostgres } from "../../tests/fakes/stalled-postgres.ts";
import { describeCliFailure, runDatabaseCli, type CliDeps } from "./cli.ts";

// PGlite sessions run as its built-in superuser, so the reported role is "postgres".
function pgliteExecutor(onClose: () => void): MigrationExecutor {
  const { executor } = createPgliteMigrationExecutor();
  return {
    ...executor,
    async close() {
      onClose();
      await executor.close();
    },
  };
}

const parseLine = (line: string): unknown => JSON.parse(line);

const productionEnv = {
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

test("applies local migrations via the workspace loader and closes the executor", async () => {
  const calls: string[] = [];
  let closed = 0;
  const deps: CliDeps = {
    env: { APP_PROFILE: "local" },
    createExecutor: () => pgliteExecutor(() => (closed += 1)),
    executeMigrations: (_executor, profile) => {
      calls.push(profile);
      return Promise.resolve({ applied: ["0001_app_schema.sql"], skipped: [], concurrent: [] });
    },
    write: (text) => calls.push(text),
  };

  await runDatabaseCli(["migrate"], deps);
  expect(calls.map((call) => (call.startsWith("{") ? parseLine(call) : call))).toEqual([
    "local",
    {
      command: "migrate",
      role: "postgres",
      outcome: "migrated",
      applied: ["0001_app_schema.sql"],
      skipped: 0,
    },
  ]);
  expect(closed).toBe(1);
}, 30_000);

const failures = [
  [
    new MigrationFailure({
      code: "MIGRATION_FAILED",
      migration: "0002_runtime_settings.sql",
      applied: ["0001_app_schema.sql"],
      sqlState: "42710",
    }),
    {
      outcome: "failed",
      failed: "0002_runtime_settings.sql",
      applied: ["0001_app_schema.sql"],
      sqlState: "42710",
    },
  ],
  [
    new MigrationLockTimeoutFailure({ code: "MIGRATION_LOCK_TIMEOUT", timeoutMs: 250 }),
    { outcome: "lock_timeout", applied: [], timeoutMs: 250 },
  ],
] as const;

test.each(failures)(
  "reports a stopped migration run by role, versions and outcome only",
  async (failure, report) => {
    const written: string[] = [];
    const deps: CliDeps = {
      env: { APP_PROFILE: "local" },
      createExecutor: () => pgliteExecutor(() => {}),
      executeMigrations: () => Promise.reject(failure),
      write: (text) => written.push(text),
    };
    await expect(runDatabaseCli(["migrate"], deps)).rejects.toBe(failure);
    expect(written.map(parseLine)).toEqual([{ command: "migrate", role: "postgres", ...report }]);
    expect(written.join("")).not.toContain("local-migrator-password");
  },
  30_000,
);

test("describes unexpected failures without connection details", () => {
  const unreachable = Object.assign(new Error("getaddrinfo ENOTFOUND db.internal.example"), { code: "ENOTFOUND" });
  expect(describeCliFailure(unreachable)).toBe("Database command failed: Error ENOTFOUND");
  expect(describeCliFailure({ fields: ["MIGRATION_DATABASE_URL"] })).toBe(
    "Invalid configuration. Supply valid values within configured bounds. Fields: MIGRATION_DATABASE_URL",
  );
  expect(describeCliFailure("thrown text")).toBe("Database command failed");
});

test("names an out-of-range lock setting at the CLI without printing its value", async () => {
  const deps: CliDeps = {
    env: { APP_PROFILE: "local", MIGRATION_LOCK_RETRY_MS: "5", MIGRATION_LOCK_TIMEOUT_MS: "600001" },
    createExecutor: () => pgliteExecutor(() => {}),
    write: () => {},
  };
  const failure = await runDatabaseCli(["migrate"], deps).catch((error: unknown) => error);
  expect(failure).toMatchObject({
    code: "VALIDATION_ERROR",
    fields: ["MIGRATION_LOCK_TIMEOUT_MS", "MIGRATION_LOCK_RETRY_MS"],
  });
  expect(describeCliFailure(failure)).toBe(
    "Invalid configuration. Supply valid values within configured bounds. Fields: MIGRATION_LOCK_TIMEOUT_MS, MIGRATION_LOCK_RETRY_MS",
  );
});

test("rejects reset outside local databases and unknown commands", async () => {
  let closed = 0;
  const deps: CliDeps = {
    env: { APP_PROFILE: "production", ...productionEnv },
    createExecutor: () => pgliteExecutor(() => (closed += 1)),
    write: () => {},
  };
  await expect(runDatabaseCli(["reset"], deps)).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    fields: ["MIGRATION_DATABASE_URL"],
  });
  await expect(runDatabaseCli(["unknown"], { ...deps, env: { APP_PROFILE: "local" } })).rejects.toThrow(
    "Unknown database command. Use migrate, reset or runtime-role.",
  );
  expect(closed).toBe(2);
}, 30_000);

const noAttributes = {
  superuser: false,
  createRole: false,
  createDb: false,
  bypassRls: false,
  replication: false,
};

async function runtimePool(role: "postgres" | "slides_app") {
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

test("verifies the runtime role through the runtime settings and prints its sanitized report", async () => {
  const { deps, opened, ended } = await runtimePool("slides_app");
  const printed: string[] = [];
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation((text) => printed.push(String(text)) > 0);
  onTestFinished(() => stdout.mockRestore());
  await runDatabaseCli(["runtime-role"], deps);
  expect(printed.map(parseLine)).toEqual([
    {
      command: "runtime-role",
      role: "slides_app",
      restricted: true,
      attributes: noAttributes,
      ddl: "refused",
      ledger: "refused",
    },
  ]);
  expect([opened, ended()]).toEqual([["slides_app"], 1]);
}, 30_000);

test("fails the runtime-role check for an unrestricted role after printing what it can do", async () => {
  const { deps, ended } = await runtimePool("postgres");
  const written: string[] = [];
  const failure = await runDatabaseCli(["runtime-role"], { ...deps, write: (text) => written.push(text) }).catch(
    (error: unknown) => error,
  );
  expect(describeCliFailure(failure)).toBe("Runtime role is not restricted.");
  expect(written.map(parseLine)).toEqual([
    {
      command: "runtime-role",
      role: "postgres",
      restricted: false,
      attributes: { superuser: true, createRole: true, createDb: true, bypassRls: true, replication: true },
      ddl: "allowed",
      ledger: "readable",
    },
  ]);
  expect(ended()).toBe(1);
}, 30_000);

test("applies the workspace migrations of the profile when no runner is supplied", async () => {
  const { executor } = createPgliteMigrationExecutor();
  const written: string[] = [];
  await runDatabaseCli(["migrate"], {
    env: { APP_PROFILE: "production", ...productionEnv },
    createExecutor: () => executor,
    write: (text) => written.push(text),
  });
  const [report] = written.map(parseLine);
  expect(report).toEqual({
    command: "migrate",
    role: "postgres",
    outcome: "migrated",
    applied: [
      "0001_app_schema.sql",
      "0002_runtime_settings.sql",
      "0003_webhook_events.sql",
      "0004_accounts.sql",
      "0005_staff_grants.sql",
      "0006_account_preferences.sql",
      "0007_clerk_account_status.sql",
      "0008_account_preferences_locale.sql",
      "0009_account_preferences_instructions.sql",
      "0010_account_profile_display_name.sql",
    ],
    skipped: 0,
  });
}, 30_000);

test("resets an allowed local database and reports it", async () => {
  const { executor } = createPgliteMigrationExecutor();
  await executor.inTransaction("CREATE SCHEMA app; CREATE TABLE app.scratch (value text)");
  const written: string[] = [];
  let closed = 0;
  await runDatabaseCli(["reset"], {
    env: { APP_PROFILE: "local" },
    createExecutor: () => ({
      ...executor,
      // PGlite names its database "postgres"; the reset guard reads it as the local database.
      query: (sql) => executor.query(sql.replace("current_database()", "'slides_local'")),
      async close() {
        closed += 1;
        await executor.close();
      },
    }),
    write: (text) => written.push(text),
  });
  expect(written).toEqual(["Development database reset.\n"]);
  expect(closed).toBe(1);
}, 30_000);

test("rethrows an unexpected migration error without a report line", async () => {
  const unexpected = new TypeError("runner bug");
  const written: string[] = [];
  const deps: CliDeps = {
    env: { APP_PROFILE: "local" },
    createExecutor: () => pgliteExecutor(() => {}),
    executeMigrations: () => Promise.reject(unexpected),
    write: (text) => written.push(text),
  };
  await expect(runDatabaseCli(["migrate"], deps)).rejects.toBe(unexpected);
  expect(written).toEqual([]);
  expect(describeCliFailure(unexpected)).toBe("Database command failed: TypeError");
}, 30_000);

test("reads the process environment and builds the pg executor when no dependencies are given", async () => {
  vi.stubEnv("APP_PROFILE", "local");
  onTestFinished(() => void vi.unstubAllEnvs());
  await expect(runDatabaseCli(["unknown"])).rejects.toThrow(
    "Unknown database command. Use migrate, reset or runtime-role.",
  );
});

test("connects the runtime-role check through the pg pool by default and names a failed connect safely", async () => {
  const postgres = await createStalledPostgres("startup");
  onTestFinished(() => postgres.close());
  const env = { APP_PROFILE: "local", APP_DATABASE_URL: postgres.url, DB_CONNECT_TIMEOUT_MS: "100" };
  const failure = await runDatabaseCli(["runtime-role"], { env }).catch((error: unknown) => error);
  expect(describeCliFailure(failure)).toBe("Database command failed: Error");
  expect(postgres.connectionCount()).toBe(1);
}, 30_000);

test("stops a migration run whose session reports no role before running anything", async () => {
  let ran = 0;
  let closed = 0;
  const deps: CliDeps = {
    env: { APP_PROFILE: "local" },
    createExecutor: () => ({ ...pgliteExecutor(() => (closed += 1)), query: () => Promise.resolve([]) }),
    executeMigrations: () => {
      ran += 1;
      return Promise.resolve({ applied: [], skipped: [], concurrent: [] });
    },
    write: () => {},
  };
  await expect(runDatabaseCli(["migrate"], deps)).rejects.toThrow("Migration session reported no role.");
  expect([ran, closed]).toEqual([0, 1]);
}, 30_000);
