import { expect, test } from "vitest";
import { createPglitePoolHarness } from "../../../../tests/fakes/pglite-pool.ts";
import { inspectRuntimeRole } from "../../index.ts";

test("reports a session that can change the schema as an unrestricted runtime role", async () => {
  const harness = createPglitePoolHarness();
  try {
    await harness.query("CREATE SCHEMA app");
    await harness.query("CREATE TABLE app.schema_migrations (name text PRIMARY KEY)");
    expect(await inspectRuntimeRole(harness.pool)).toEqual({
      role: "postgres",
      restricted: false,
      attributes: { superuser: true, createRole: true, createDb: true, bypassRls: true, replication: true },
      ddl: "allowed",
      ledger: "readable",
    });
    expect(await harness.query("SELECT to_regclass('app.runtime_ddl_probe')::text AS rel")).toEqual([
      { rel: null },
    ]);
  } finally {
    await harness.close();
  }
}, 30_000);

const noAttributes = {
  superuser: false,
  createRole: false,
  createDb: false,
  bypassRls: false,
  replication: false,
};

async function inspectAs(grants: string) {
  const harness = createPglitePoolHarness();
  try {
    await harness.query("CREATE SCHEMA app; CREATE TABLE app.schema_migrations (name text PRIMARY KEY)");
    await harness.query(`CREATE ROLE slides_app LOGIN; GRANT USAGE ON SCHEMA app TO slides_app; ${grants}`);
    await harness.query("SET ROLE slides_app");
    return await inspectRuntimeRole(harness.pool);
  } finally {
    await harness.close();
  }
}

test("reports a role without attributes, DDL or ledger access as restricted", async () => {
  expect(await inspectAs("REVOKE CREATE ON SCHEMA public FROM PUBLIC")).toEqual({
    role: "slides_app",
    restricted: true,
    attributes: noAttributes,
    ddl: "refused",
    ledger: "refused",
  });
}, 30_000);

test("reports one allowed DDL probe as allowed DDL even when the ledger is refused", async () => {
  expect(await inspectAs("GRANT CREATE ON SCHEMA public TO slides_app")).toEqual({
    role: "slides_app",
    restricted: false,
    attributes: noAttributes,
    ddl: "allowed",
    ledger: "refused",
  });
}, 30_000);

test("reports a role with an elevated attribute as unrestricted even when every probe is refused", async () => {
  expect(await inspectAs("ALTER ROLE slides_app CREATEDB; REVOKE CREATE ON SCHEMA public FROM PUBLIC")).toEqual({
    role: "slides_app",
    restricted: false,
    attributes: { ...noAttributes, createDb: true },
    ddl: "refused",
    ledger: "refused",
  });
}, 30_000);

test("fails a probe for a reason other than privilege instead of reporting it refused", async () => {
  const harness = createPglitePoolHarness();
  try {
    await expect(inspectRuntimeRole(harness.pool)).rejects.toThrow('schema "app" does not exist');
    expect(await harness.query("SELECT 1 AS released")).toEqual([{ released: 1 }]);
  } finally {
    await harness.close();
  }
}, 30_000);

test("refuses a session that reports no role and releases its connection", async () => {
  const harness = createPglitePoolHarness();
  try {
    let released = 0;
    const pool = {
      ...harness.pool,
      async connect() {
        const client = await harness.pool.connect();
        return {
          query: () => Promise.resolve({ rows: [] }),
          release: () => {
            released += 1;
            client.release();
          },
        };
      },
    };
    await expect(inspectRuntimeRole(pool)).rejects.toThrow("Runtime session reported no role.");
    expect(released).toBe(1);
  } finally {
    await harness.close();
  }
}, 30_000);
