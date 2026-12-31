import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { toggleCancellation } from "../../lib/cancellation.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const openAccount = provisionedAccounts();
const baseTime = new Date("2027-01-10T09:00:00.000Z");

test("toggleCancellation refuses with not_available when selling is disabled", async () => {
  const { tenantId, database } = await openAccount(baseTime);
  const result = await toggleCancellation(
    {
      database,
      now: () => baseTime,
      catalog: () => Promise.resolve({ graceDays: 7 }),
      selling: undefined,
    },
    tenantIdSchema.parse(tenantId),
    { cancelAtPeriodEnd: true, requestKey: "0199f0c0-0000-4000-8000-000000000099" },
  );
  expect(result).toEqual({ status: "refused", reason: "not_available" });
});
