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
