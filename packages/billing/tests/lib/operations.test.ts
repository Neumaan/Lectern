import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { provisionedAccounts } from "../account-fixture.ts";
import { createOpsClockEnv } from "../dodo-records-fixture.ts";

const openAccount = provisionedAccounts();

test("operations face syncs unknown purchases into the mismatch ledger", async () => {
  const anchor = new Date("2027-01-10T09:00:00.000Z");
  const { database } = await openAccount(anchor);
  const { ops } = await createOpsClockEnv(database, anchor, {
    operationsTenantId: tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000002"),
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_none" })).toEqual({
    status: "mismatch",
    kind: "unknown_purchase",
  });
});
