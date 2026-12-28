import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../tests/fakes/runtime-config-harness.ts";
import { exerciseTenantIsolation } from "./tenant-proof.ts";

const first = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const second = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000b2");

test("proves tenant row isolation using the restricted role and leaves no synthetic events", async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(() => database.close());
  const scope = { first, second, runId: "b51ecac2-a890-4f35-9d98-2c8f1eb9ac04" };
  expect(await exerciseTenantIsolation(database, scope)).toEqual({
    ownRows: [1, 1],
    foreignWrites: "refused",
    committedRows: [0, 0],
  });
  expect(await exerciseTenantIsolation(database, scope)).toEqual({
    ownRows: [1, 1],
    foreignWrites: "refused",
    committedRows: [0, 0],
  });
}, 30_000);
