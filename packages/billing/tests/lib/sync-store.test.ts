import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { createOperations } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const openAccount = provisionedAccounts();
const opsTenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000003");
const now = new Date("2027-01-10T09:00:00.000Z");

test("stores one mismatch finding per kind and Dodo reference across repeated syncs", async () => {
  const { database } = await openAccount(now);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const ops = createOperations({
    database,
    operationsTenantId: opsTenant,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => now,
  });
  await ops.syncPurchase({ kind: "payment", id: "pay_dup" });
  await ops.syncPurchase({ kind: "payment", id: "pay_dup" });
  const rows = await database.withTenant(opsTenant, (tx) =>
    tx.execute("SELECT kind, dodo_reference FROM app.billing_mismatches"),
  );
  expect(rows).toEqual([{ kind: "unknown_purchase", dodo_reference: "pay_dup" }]);
});
