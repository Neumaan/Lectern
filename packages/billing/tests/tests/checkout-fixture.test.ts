import { expect, test } from "vitest";
import { checkoutAccounts, requestKey } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();

test("accounts share one database and never share a Dodo reference", async () => {
  const [first, second] = [await openAccount(), await openAccount()];
  expect(first.tenantId).not.toBe(second.tenantId);
  expect(await first.buy(1)).toEqual(first.page(1));
  expect(await second.buy(1)).toEqual(second.page(1));
  expect(first.page(1)).not.toEqual(second.page(1));
  expect(requestKey(1)).toBe("0199f0c0-0000-4000-8000-000000000001");
});
