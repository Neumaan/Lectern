import { expect, onTestFinished, test, vi } from "vitest";
import { createStalledPostgres } from "../../../../tests/fakes/stalled-postgres.ts";
import { createPgMigrationExecutor, parseDatabaseEnv } from "../../index.ts";

test("keeps one session for the run and never reconnects without the migration lock", async () => {
  const postgres = await createStalledPostgres("startup");
  onTestFinished(() => postgres.close());
  const settings = {
    ...parseDatabaseEnv({ APP_PROFILE: "local" }),
    migrationUrl: postgres.url,
    connectTimeoutMs: 100,
  };
  const executor = createPgMigrationExecutor(settings);
  onTestFinished(() => executor.close());
  await expect(executor.query("SELECT pg_try_advisory_lock(1)")).rejects.toThrow();
  await expect(executor.inTransaction("SELECT 1")).rejects.toThrow();
  await expect(executor.outsideTransaction("SELECT 1")).rejects.toThrow();
  expect(postgres.connectionCount()).toBe(1);
});

test("a dropped migration session fails the run instead of crashing the process or reconnecting", async () => {
  const postgres = await createStalledPostgres("query");
  const settings = { ...parseDatabaseEnv({ APP_PROFILE: "local" }), migrationUrl: postgres.url };
  const executor = createPgMigrationExecutor(settings);
  onTestFinished(() => executor.close());
  const pending = executor.query("SELECT 1");
  await vi.waitFor(() => expect(postgres.queryCount()).toBe(1));
  await postgres.close();
  await expect(pending).rejects.toThrow("Connection terminated unexpectedly");
  await expect(executor.inTransaction("SELECT 1")).rejects.toMatchObject({ _tag: "MigrationSessionFailure" });
  expect(postgres.connectionCount()).toBe(1);
});
