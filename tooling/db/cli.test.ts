import { MigrationFailure, MigrationLockTimeoutFailure, type MigrationExecutor } from "@acme/db";
import { expect, test } from "vitest";
import { createPgliteMigrationExecutor } from "../../tests/fakes/pglite-pool.ts";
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
    env: {
      APP_PROFILE: "production",
      APP_DATABASE_URL: "postgresql://u:p@db.internal/slides_production",
      MIGRATION_DATABASE_URL: "postgresql://u:p@db.internal/slides_production",
      DB_CONNECT_TIMEOUT_MS: "3000",
      DB_IDLE_TIMEOUT_MS: "10000",
      DB_STATEMENT_TIMEOUT_MS: "5000",
      DB_MAX_CONNECTIONS: "4",
      MIGRATION_LOCK_KEY: "424242",
      MIGRATION_LOCK_TIMEOUT_MS: "15000",
      MIGRATION_LOCK_RETRY_MS: "500",
    },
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
