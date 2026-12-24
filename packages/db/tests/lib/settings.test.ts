import { expect, test } from "vitest";
import { parseDatabaseEnv, postgresUrlSchema } from "../../index.ts";

test("validates Postgres URLs and rejects malformed schemes or missing database names", () => {
  expect(postgresUrlSchema.safeParse("postgresql://u:p@127.0.0.1:5432/slides_local").success).toBe(true);
  expect(postgresUrlSchema.safeParse("postgres://u:p@127.0.0.1:5432/slides_local").success).toBe(true);
  expect(postgresUrlSchema.safeParse("http://127.0.0.1:5432/slides_local").success).toBe(false);
  expect(postgresUrlSchema.safeParse("postgresql://127.0.0.1:5432/").success).toBe(false);
});

test.each(["local", "ci"])("%s rejects remote database connections", (environment) => {
  expect(() =>
    parseDatabaseEnv({
      APP_ENVIRONMENT: environment,
      APP_DATABASE_URL: "postgresql://user@db.example.test/disposable",
    }),
  ).toThrow(expect.objectContaining({ fields: ["APP_DATABASE_URL"] }));
});

test("CI accepts an explicitly configured disposable Postgres on loopback", () => {
  const appUrl = "postgresql://runtime@127.0.0.1:5432/slides_test";
  expect(
    parseDatabaseEnv({
      APP_ENVIRONMENT: "ci",
      APP_DATABASE_URL: appUrl,
      MIGRATION_DATABASE_URL: "postgresql://migrator@127.0.0.1:5432/slides_test",
      DB_CONNECT_TIMEOUT_MS: "3000",
      DB_IDLE_TIMEOUT_MS: "10000",
      DB_STATEMENT_TIMEOUT_MS: "5000",
      DB_MAX_CONNECTIONS: "4",
    }),
  ).toMatchObject({ profile: "production", appUrl });
});

test.each(["staging", "production"])("%s binds credentials to their declared database targets", (environment) => {
  const database = {
    APP_ENVIRONMENT: environment,
    APP_DATABASE_URL: "postgresql://runtime@pool.example.test/isolated?sslmode=require",
    APP_DATABASE_TARGET: "pool.example.test/isolated",
    MIGRATION_DATABASE_URL: "postgresql://migrator@direct.example.test/isolated?sslmode=require",
    MIGRATION_DATABASE_TARGET: "direct.example.test/isolated",
    DB_CONNECT_TIMEOUT_MS: "3000",
    DB_IDLE_TIMEOUT_MS: "10000",
    DB_STATEMENT_TIMEOUT_MS: "5000",
    DB_MAX_CONNECTIONS: "4",
  };
  expect(parseDatabaseEnv(database).migrationUrl).toBe(database.MIGRATION_DATABASE_URL);
  expect(() => parseDatabaseEnv({ ...database, APP_DATABASE_TARGET: undefined })).toThrow(
    expect.objectContaining({ fields: ["APP_DATABASE_TARGET"] }),
  );
  expect(() =>
    parseDatabaseEnv({ ...database, APP_DATABASE_URL: database.APP_DATABASE_URL + "&host=other.example.test" }),
  ).toThrow(expect.objectContaining({ fields: ["APP_DATABASE_URL"] }));
  expect(() =>
    parseDatabaseEnv({ ...database, MIGRATION_DATABASE_URL: "postgresql://migrator@other.example.test/isolated" }),
  ).toThrow(expect.objectContaining({ fields: ["MIGRATION_DATABASE_URL"] }));
});

test("rejects non-decimal or out-of-range numeric database settings", () => {
  const base = {
    APP_PROFILE: "local",
    APP_DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/slides_local",
    MIGRATION_DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/slides_local",
  };
  expect(() => parseDatabaseEnv({ ...base, DB_MAX_CONNECTIONS: "1e1" })).toThrow();
  expect(() => parseDatabaseEnv({ ...base, DB_MAX_CONNECTIONS: "0x10" })).toThrow();
  expect(() => parseDatabaseEnv({ ...base, DB_CONNECT_TIMEOUT_MS: "10001" })).toThrow();
  expect(parseDatabaseEnv({ ...base, DB_MAX_CONNECTIONS: "12" }).maxConnections).toBe(12);
});
