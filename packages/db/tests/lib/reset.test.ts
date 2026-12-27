import { expect, test } from "vitest";
import { createPgliteMigrationExecutor } from "../../../../tests/fakes/pglite-pool.ts";
import { isAllowedResetTarget, resetDevelopmentDatabase, type MigrationExecutor } from "../../index.ts";

const localUrl = "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local";

const unusedExecutor: MigrationExecutor = {
  logger: { error: () => undefined },
  inTransaction: () => Promise.reject(new Error("Should not run reset SQL")),
  outsideTransaction: () => Promise.reject(new Error("Should not run outside transaction")),
  query: () => Promise.reject(new Error("Should not query")),
  close: () => Promise.resolve(),
};

test("rejects reset targets outside local development and test databases", async () => {
  expect(isAllowedResetTarget(localUrl, "local")).toBe(true);
  expect(isAllowedResetTarget("postgresql://u:p@localhost:5432/slides_test", "local")).toBe(true);
  expect(isAllowedResetTarget("postgresql://u:p@db.internal:5432/slides_local", "local")).toBe(false);
  expect(isAllowedResetTarget("postgresql://u:p@127.0.0.1:5432/slides_production", "local")).toBe(false);
  expect(isAllowedResetTarget(`${localUrl}?host=prod.db.internal`, "local")).toBe(false);
  expect(isAllowedResetTarget(localUrl, "production")).toBe(false);

  await expect(
    resetDevelopmentDatabase(unusedExecutor, `${localUrl}?host=prod.db.internal`, "local"),
  ).rejects.toMatchObject({
    code: "VALIDATION_ERROR",
    fields: ["MIGRATION_DATABASE_URL"],
  });
});

test("rejects reset when current_database does not match an allowed database", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const wrongDbExecutor: MigrationExecutor = {
      ...unusedExecutor,
      query: (sql) => executor.query(sql.replace("current_database()", "'slides_production'")),
    };
    await expect(resetDevelopmentDatabase(wrongDbExecutor, localUrl, "local")).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["MIGRATION_DATABASE_URL"],
    });
  } finally {
    await executor.close();
  }
}, 30_000);

test("drops and recreates only the app schema for an allowed local target", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const localDbExecutor: MigrationExecutor = {
      ...executor,
      query: (sql) => executor.query(sql.replace("current_database()", "'slides_local'")),
    };
    await localDbExecutor.inTransaction(
      "CREATE SCHEMA app; CREATE TABLE app.scratch (value text); INSERT INTO app.scratch VALUES ('remove-me');",
    );
    await resetDevelopmentDatabase(localDbExecutor, localUrl, "local");
    const tables = await localDbExecutor.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'app'",
    );
    expect(tables).toEqual([]);
  } finally {
    await executor.close();
  }
}, 30_000);
