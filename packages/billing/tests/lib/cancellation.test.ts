import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { createCustomer } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const openAccount = provisionedAccounts();
const baseTime = new Date("2027-01-10T09:00:00.000Z");

test("cancelSubscription refuses with not_available when selling is disabled", async () => {
  const { tenantId, database } = await openAccount(baseTime);
  const customer = createCustomer({
    database,
    now: () => baseTime,
    catalog: () => Promise.resolve({ version: 1, newSalesAllowed: true, graceDays: 7, plans: [] }),
    selling: undefined,
  });
  const result = await customer.cancelSubscription(tenantIdSchema.parse(tenantId), {
    requestKey: "0199f0c0-0000-4000-8000-000000000099",
  });
  expect(result).toEqual({ status: "refused", reason: "not_available" });
});
