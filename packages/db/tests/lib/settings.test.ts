import { expect, test } from "vitest";
import { parseDatabaseEnv, postgresUrlSchema } from "../../index.ts";

test("validates Postgres URLs and rejects malformed schemes or missing database names", () => {
  expect(postgresUrlSchema.safeParse("postgresql://u:p@127.0.0.1:5432/slides_local").success).toBe(true);
  expect(postgresUrlSchema.safeParse("postgres://u:p@127.0.0.1:5432/slides_local").success).toBe(true);
  expect(postgresUrlSchema.safeParse("http://127.0.0.1:5432/slides_local").success).toBe(false);
  expect(postgresUrlSchema.safeParse("postgresql://127.0.0.1:5432/").success).toBe(false);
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
