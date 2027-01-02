import { expect, test } from "vitest";
import { addUtcMonths, claimFirstCreation } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { setupSyncedSubscriber } from "../dodo-records-fixture.ts";

const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");

test("claimFirstCreation succeeds once for the first paid subscription order and rejects repeats", async () => {
  const ctx = await setupSyncedSubscriber({
    openAccount,
    anchor: jan10,
    end: addUtcMonths(jan10, 1),
    requestKey: "0199f0c0-0000-7000-8000-000000000901",
    subId: "sub_fc1",
    payId: "pay_fc1",
  });
  expect(await claimFirstCreation(ctx.database, ctx.tenantId, "not-a-uuid")).toEqual({ claimed: false });
  expect(await claimFirstCreation(ctx.database, ctx.tenantId, ctx.orderId)).toEqual({ claimed: true });
  expect(await claimFirstCreation(ctx.database, ctx.tenantId, ctx.orderId)).toEqual({ claimed: false });
}, 30_000);

test("claimFirstCreation refuses an unknown order ID", async () => {
  const account = await openAccount(jan10);
  const missingOrderId = "0199f0c0-0000-7000-8000-000000000999";
  expect(await claimFirstCreation(account.database, account.tenantId, missingOrderId)).toEqual({
    claimed: false,
  });
}, 30_000);
