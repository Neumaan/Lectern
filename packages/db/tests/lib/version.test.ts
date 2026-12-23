import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { createPglitePoolHarness } from "../../../../tests/fakes/pglite-pool.ts";
import { StaleWriteFailure, updateVersionedRow, type TenantTransaction } from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000201");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000202");
const rowId = "0199f0c0-0000-7000-8000-000000000203";

function emptyTx(currentTenant: typeof tenantA): TenantTransaction {
  return {
    currentTenantId: () => Promise.resolve(currentTenant),
    execute: () => Promise.resolve([]),
  };
}

test("coerces bigint version strings into safe integers when updating a row", async () => {
  const harness = createPglitePoolHarness();
  try {
    await harness.query(
      "CREATE SCHEMA app; CREATE TABLE app.tenant_fixture (id uuid PRIMARY KEY, tenant_id uuid NOT NULL, version bigint NOT NULL, content text NOT NULL);",
    );
    await harness.query(
      "INSERT INTO app.tenant_fixture (id, tenant_id, version, content) VALUES ($1, $2, 1, 'initial')",
      [rowId, tenantA],
    );
    const tx: TenantTransaction = {
      currentTenantId: () => Promise.resolve(tenantA),
      execute: (sql, values) =>
        harness.query(sql.replace("RETURNING id, version", "RETURNING id, version::text AS version"), values),
    };
    const result = await updateVersionedRow(tx, {
      table: "app.tenant_fixture",
      tenantId: tenantA,
      id: rowId,
      expectedVersion: 1,
      column: "content",
      value: "updated",
    });
    expect(result).toEqual({ id: rowId, version: 2 });
  } finally {
    await harness.close();
  }
}, 30_000);

test("rejects mismatched tenant context, unsafe identifiers, and zero updated rows", async () => {
  await expect(
    updateVersionedRow(emptyTx(tenantA), {
      table: "app.tenant_fixture",
      tenantId: tenantB,
      id: rowId,
      expectedVersion: 1,
      column: "content",
      value: "nope",
    }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["tenantId"] });
  await expect(
    updateVersionedRow(emptyTx(tenantA), {
      table: "app.tenant_fixture",
      tenantId: tenantA,
      id: "not-a-uuid",
      expectedVersion: 1,
      column: "content",
      value: "nope",
    }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["id", "expectedVersion"] });
  await expect(
    updateVersionedRow(emptyTx(tenantA), {
      table: "app.tenant_fixture",
      tenantId: tenantA,
      id: rowId,
      expectedVersion: 3,
      column: "content",
      value: "stale",
    }),
  ).rejects.toBeInstanceOf(StaleWriteFailure);
});
