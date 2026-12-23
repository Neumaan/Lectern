import { expect, test } from "vitest";
import { runDatabaseCli, type CliDeps } from "./cli.ts";

function stubExecutor(onClose: () => void) {
  return {
    inTransaction: () => Promise.resolve(),
    outsideTransaction: () => Promise.resolve(),
    query: () => Promise.resolve([]),
    close() {
      onClose();
      return Promise.resolve();
    },
  };
}

test("applies local migrations via the workspace loader and closes the executor", async () => {
  const calls: string[] = [];
  let closed = 0;
  const deps: CliDeps = {
    env: { APP_PROFILE: "local" },
    createExecutor: () => stubExecutor(() => (closed += 1)),
    executeMigrations: (_executor, profile) => {
      calls.push(profile);
      return Promise.resolve({ applied: ["0001_app_schema.sql"], skipped: [], concurrent: [] });
    },
    write: (text) => calls.push(text),
  };

  await runDatabaseCli(["migrate"], deps);
  expect(calls).toEqual(["local", "Migrations applied 1, skipped 0, concurrent 0.\n"]);
  expect(closed).toBe(1);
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
    },
    createExecutor: () => stubExecutor(() => (closed += 1)),
    write: () => {},
  };
  await expect(runDatabaseCli(["reset"], deps)).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    fields: ["MIGRATION_DATABASE_URL"],
  });
  await expect(runDatabaseCli(["unknown"], { ...deps, env: { APP_PROFILE: "local" } })).rejects.toThrow(
    "Unknown database command. Use migrate or reset.",
  );
  expect(closed).toBe(2);
});
