import { parseAppDatabaseEnv, parseDatabaseEnv } from "@acme/db";
import { expect, test } from "vitest";
import { noAttributes, parseLine, pgliteExecutor, productionEnv, runtimePool } from "./cli-helpers.ts";

const roleAttributes = `SELECT rolsuper AS superuser, rolcreaterole AS "createRole", rolcreatedb AS "createDb",
  rolbypassrls AS "bypassRls", rolreplication AS replication FROM pg_roles WHERE rolname = current_user`;
const schemaAccess = `SELECT current_user AS role, has_schema_privilege('app', 'USAGE') AS "appUsage",
  has_table_privilege('app.schema_migrations', 'SELECT') AS "ledgerRead",
  has_schema_privilege('public', 'CREATE') AS "publicCreate"`;

test("the production environment is a complete hosted database configuration", () => {
  expect(parseDatabaseEnv({ APP_PROFILE: "production", ...productionEnv }, "production")).toEqual({
    profile: "production",
    appUrl: productionEnv.APP_DATABASE_URL,
    migrationUrl: productionEnv.MIGRATION_DATABASE_URL,
    connectTimeoutMs: 3_000,
    idleTimeoutMs: 10_000,
    statementTimeoutMs: 5_000,
    maxConnections: 4,
    migrationLock: { key: 424_242, timeoutMs: 15_000, retryMs: 500 },
  });
});

test("the migration executor runs as the PGlite superuser and reports when the CLI closes it", async () => {
  let closed = 0;
  const executor = pgliteExecutor(() => (closed += 1));
  expect(await executor.query("SELECT current_user AS role")).toEqual([{ role: "postgres" }]);
  await executor.close();
  expect(closed).toBe(1);
}, 30_000);

test("the runtime pool records the role it opened for and counts each close", async () => {
  const { deps, opened, ended } = await runtimePool("slides_app");
  const pool = deps.createRuntimePool?.(parseAppDatabaseEnv({ APP_PROFILE: "local" }, "local"));
  expect(deps.env).toEqual({ APP_PROFILE: "local" });
  expect(opened).toEqual(["slides_app"]);
  expect((await pool?.query(schemaAccess))?.rows).toEqual([
    { role: "slides_app", appUsage: true, ledgerRead: false, publicCreate: false },
  ]);
  expect((await pool?.query(roleAttributes))?.rows).toEqual([noAttributes]);
  await pool?.end();
  expect(ended()).toBe(1);
}, 30_000);

test("the superuser runtime pool keeps the PGlite role and its attributes", async () => {
  const { deps } = await runtimePool("postgres");
  const pool = deps.createRuntimePool?.(parseAppDatabaseEnv({ APP_PROFILE: "local" }, "local"));
  expect((await pool?.query(roleAttributes))?.rows).toEqual([
    { superuser: true, createRole: true, createDb: true, bypassRls: true, replication: true },
  ]);
  await pool?.end();
}, 30_000);

test("each CLI output line parses as one JSON report", () => {
  expect(parseLine('{"command":"migrate","applied":["0001_app_schema.sql"]}')).toEqual({
    command: "migrate",
    applied: ["0001_app_schema.sql"],
  });
  expect(() => parseLine("migrate")).toThrow(SyntaxError);
});
