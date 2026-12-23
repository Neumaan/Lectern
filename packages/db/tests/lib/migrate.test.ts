import { expect, test } from "vitest";
import { createPgliteMigrationExecutor } from "../../../../tests/fakes/pglite-pool.ts";
import { loadMigrations, runMigrations, splitSqlStatements, type MigrationExecutor } from "../../index.ts";

const migrationDirs = ["packages/db/migrations", "packages/db/tests/fixtures/migrations"];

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

    const first = await runMigrations(executor, migrations);
    expect(first.applied).toEqual(expectedNames);

    await executor.inTransaction(`
      INSERT INTO app.tenant (id, owner_id) VALUES ('0199f0c0-0000-7000-8000-000000000001', '0199f0c0-0000-7000-8000-000000000002');
      INSERT INTO app.tenant_fixture (tenant_id, content)
      VALUES ('0199f0c0-0000-7000-8000-000000000001', 'preserved');
    `);

    const second = await runMigrations(executor, migrations);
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
  const executor: MigrationExecutor = {
    inTransaction(sql, values) {
      if (sql.includes("INSERT INTO app.schema_migrations")) {
        const name = typeof values?.[0] === "string" ? values[0] : "";
        recorded.push({ name, values });
      }
      return Promise.resolve();
    },
    outsideTransaction(sql) {
      outside.push(sql);
      return Promise.resolve();
    },
    query: () => Promise.resolve([]),
    close: () => Promise.resolve(),
  };

  const result = await runMigrations(executor, concurrent);
  expect(result.concurrent).toEqual(["0003_tenant_fixture_index.concurrent.sql"]);
  expect(outside).toEqual([concurrent[0]?.sql]);
  expect(recorded).toEqual([
    {
      name: "0003_tenant_fixture_index.concurrent.sql",
      values: ["0003_tenant_fixture_index.concurrent.sql", concurrent[0]?.checksum],
    },
  ]);
  expect(result.applied).toEqual(["0003_tenant_fixture_index.concurrent.sql"]);
});

test("passes migration SQL and ledger follow-up in a single transaction for non-concurrent migrations", async () => {
  const all = await loadMigrations(migrationDirs);
  const first = all[0];
  if (first === undefined) throw new Error("Missing first migration");
  const txCalls: { sql: string; followUp: { sql: string; values: readonly unknown[] } | undefined }[] = [];
  const executor: MigrationExecutor = {
    inTransaction(sql, _values, followUp) {
      txCalls.push({ sql, followUp });
      return Promise.resolve();
    },
    outsideTransaction: () => Promise.resolve(),
    query: () => Promise.resolve([]),
    close: () => Promise.resolve(),
  };

  await runMigrations(executor, [first]);
  expect(txCalls).toHaveLength(2);
  expect(txCalls[1]?.followUp).toEqual({
    sql: "INSERT INTO app.schema_migrations (name, checksum) VALUES ($1, $2) ON CONFLICT DO NOTHING;",
    values: [first.name, first.checksum],
  });
});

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
    await runMigrations(executor, migrations);
    const altered = [{ ...first, checksum: "tampered" }];
    await expect(runMigrations(executor, altered)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      fields: ["migration"],
    });
  } finally {
    await executor.close();
  }
}, 30_000);
