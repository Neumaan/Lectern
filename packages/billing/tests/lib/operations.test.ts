import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { createOperations } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const openAccount = provisionedAccounts();
const opsTenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000002");

test("operations face syncs unknown purchases into the mismatch ledger", async () => {
  const { database } = await openAccount(new Date("2027-01-10T09:00:00.000Z"));
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const ops = createOperations({
    database,
    operationsTenantId: opsTenant,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => new Date("2027-01-10T09:00:00.000Z"),
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_none" })).toEqual({
    status: "mismatch",
    kind: "unknown_purchase",
  });
});
