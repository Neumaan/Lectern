import { expect, onTestFinished, test } from "vitest";
import { createPgliteMigrationExecutor } from "../../../../tests/fakes/pglite-pool.ts";
import {
  loadMigrations,
  runMigrations,
  splitSqlStatements,
  type Migration,
  type MigrationExecutor,
} from "../../index.ts";

const migrationDirs = ["packages/db/migrations", "packages/db/tests/fixtures/migrations"];
const lock = { key: 8_421_513, timeoutMs: 2_000, retryMs: 50 };
const migration = (name: string, sql: string): Migration => ({
  name,
  sql,
  checksum: `sha-${name}`,
  concurrently: false,
});
const heldAdvisoryLocks =
  "SELECT count(*)::int AS held FROM pg_locks WHERE locktype = 'advisory' AND objid = 8421513";

test("applies compatible checked-in migrations to an empty database and reruns safely", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const all = await loadMigrations(migrationDirs);
    expect(all.map((migration) => migration.name)).toEqual([
      "0001_app_schema.sql",
      "0002_runtime_settings.sql",
      "0002_tenant_fixture.sql",
      "0003_tenant_fixture_index.concurrent.sql",
      "0003_webhook_events.sql",
    ]);
    expect(all[3]?.concurrently).toBe(true);
    const migrations = all.filter((migration) => !migration.concurrently);
    const expectedNames = migrations.map(({ name }) => name);

    const first = await runMigrations(executor, migrations, lock);
    expect(first.applied).toEqual(expectedNames);

    await executor.inTransaction(`
      INSERT INTO app.tenant (id, owner_id) VALUES ('0199f0c0-0000-7000-8000-000000000001', '0199f0c0-0000-7000-8000-000000000002');
      INSERT INTO app.tenant_fixture (tenant_id, content)
      VALUES ('0199f0c0-0000-7000-8000-000000000001', 'preserved');
    `);

    const second = await runMigrations(executor, migrations, lock);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual(expectedNames);
    const rows = await executor.query<{ content: string; version: string | number }>(
      "SELECT content, version FROM app.tenant_fixture",
    );
    expect(rows.map((row) => ({ content: row.content, version: Number(row.version) }))).toEqual([
      { content: "preserved", version: 1 },
    ]);
  } finally {
    await executor.close();
  }
}, 30_000);

test("routes concurrent index migrations outside a transaction and records them with parameters", async () => {
  const all = await loadMigrations(migrationDirs);
  const concurrent = all.filter((migration) => migration.concurrently);
  const recorded: { name: string; values: readonly unknown[] | undefined }[] = [];
  const outside: string[] = [];
  const { executor: pglite } = createPgliteMigrationExecutor();
  const executor: MigrationExecutor = {
    ...pglite,
    inTransaction(sql, values, followUp) {
      if (sql.includes("INSERT INTO app.schema_migrations")) {
        const name = typeof values?.[0] === "string" ? values[0] : "";
        recorded.push({ name, values });
      }
      return pglite.inTransaction(sql, values, followUp);
    },
    outsideTransaction(sql) {
      outside.push(sql);
      return Promise.resolve();
    },
  };

  onTestFinished(() => pglite.close());
  const result = await runMigrations(executor, concurrent, lock);
  expect(result.concurrent).toEqual(["0003_tenant_fixture_index.concurrent.sql"]);
  expect(outside).toEqual([concurrent[0]?.sql]);
  expect(recorded).toEqual([
    {
      name: "0003_tenant_fixture_index.concurrent.sql",
      values: ["0003_tenant_fixture_index.concurrent.sql", concurrent[0]?.checksum],
    },
  ]);
  expect(result.applied).toEqual(["0003_tenant_fixture_index.concurrent.sql"]);
}, 30_000);

test("passes migration SQL and ledger follow-up in a single transaction for non-concurrent migrations", async () => {
  const all = await loadMigrations(migrationDirs);
  const first = all[0];
  if (first === undefined) throw new Error("Missing first migration");
  const txCalls: { sql: string; followUp: { sql: string; values: readonly unknown[] } | undefined }[] = [];
  const { executor: pglite } = createPgliteMigrationExecutor();
  const executor: MigrationExecutor = {
    ...pglite,
    inTransaction(sql, values, followUp) {
      txCalls.push({ sql, followUp });
      return pglite.inTransaction(sql, values, followUp);
    },
  };

  onTestFinished(() => pglite.close());
  await runMigrations(executor, [first], lock);
  expect(txCalls).toHaveLength(3);
  expect(txCalls[2]?.sql).toBe("SELECT pg_advisory_unlock($1)");
  expect(txCalls[1]?.followUp).toEqual({
    sql: "INSERT INTO app.schema_migrations (name, checksum) VALUES ($1, $2) ON CONFLICT DO NOTHING;",
    values: [first.name, first.checksum],
  });
}, 30_000);

test("splitSqlStatements preserves semicolons inside dollar-quoted and single-quoted bodies", () => {
  const statements = splitSqlStatements(`
    SET lock_timeout = '1s';
    CREATE FUNCTION app.demo() RETURNS text LANGUAGE plpgsql AS $$ BEGIN RETURN 'a;b'; END; $$;
    SELECT 'x;y';
  `);
  expect(statements).toHaveLength(3);
  expect(statements[1]).toContain("RETURN 'a;b';");
  expect(statements[2]).toBe("SELECT 'x;y'");
});

test("rejects a migration whose checksum changed after application", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const firstDir = migrationDirs[0];
    if (firstDir === undefined) throw new Error("Missing migration directory");
    const migrations = await loadMigrations([firstDir]);
    const first = migrations[0];
    if (first === undefined) throw new Error("Missing first migration");
    await runMigrations(executor, migrations, lock);
    const altered = [{ ...first, checksum: "tampered" }];
    await expect(runMigrations(executor, altered, lock)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["migration"],
    });
  } finally {
    await executor.close();
  }
}, 30_000);

test("holds the migration lock while migrations apply and releases it afterwards", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const probe = migration("0001_lock_probe.sql", `CREATE TABLE app.lock_probe AS ${heldAdvisoryLocks};`);
    expect(await runMigrations(executor, [probe], lock)).toMatchObject({ applied: ["0001_lock_probe.sql"] });
    expect(await executor.query("SELECT held FROM app.lock_probe")).toEqual([{ held: 1 }]);
    expect(await executor.query(heldAdvisoryLocks)).toEqual([{ held: 0 }]);
  } finally {
    await executor.close();
  }
}, 30_000);

test("a failed migration rolls back alone, keeps earlier versions recorded and releases the lock", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    const first = migration("0001_first.sql", "CREATE TABLE app.first_probe (id int);");
    const broken = migration("0002_second.sql", "CREATE TABLE app.second_probe (id int); SELECT 1 / 0;");
    const third = migration("0003_third.sql", "CREATE TABLE app.third_probe (id int);");
    await expect(runMigrations(executor, [first, broken, third], lock)).rejects.toMatchObject({
      _tag: "MigrationFailure",
      code: "MIGRATION_FAILED",
      migration: "0002_second.sql",
      applied: ["0001_first.sql"],
      sqlState: "22012",
    });
    const recorded = () =>
      executor.query<{ name: string }>("SELECT name FROM app.schema_migrations ORDER BY name");
    expect(await recorded()).toEqual([{ name: "0001_first.sql" }]);
    expect(await executor.query("SELECT to_regclass('app.second_probe') AS rel")).toEqual([{ rel: null }]);
    expect(await executor.query(heldAdvisoryLocks)).toEqual([{ held: 0 }]);

    const fixed = migration("0002_second.sql", "CREATE TABLE app.second_probe (id int);");
    expect(await runMigrations(executor, [first, fixed, third], lock)).toEqual({
      applied: ["0002_second.sql", "0003_third.sql"],
      skipped: ["0001_first.sql"],
      concurrent: [],
    });
    expect((await recorded()).map((row) => row.name)).toEqual([
      "0001_first.sql",
      "0002_second.sql",
      "0003_third.sql",
    ]);
  } finally {
    await executor.close();
  }
}, 30_000);
