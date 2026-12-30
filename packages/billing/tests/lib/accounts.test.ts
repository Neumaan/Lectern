import { expect, test } from "vitest";
import { checkoutAccounts } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();
const stored = `SELECT dodo_customer_id, customer_request_key, customer_request_address, customer_requested_at
  FROM app.billing_accounts`;

test("an account keeps its first Dodo customer and forgets the request for it", async () => {
  const account = await openAccount();
  await account.buy(1);
  expect(await account.buy(2, { address: "moved@example.com" })).toEqual(account.page(2));
  expect([...account.dodo.customers.values()].map((customer) => customer.email)).toEqual([account.address]);
  expect(await account.rows(stored)).toEqual([
    {
      dodo_customer_id: account.customerId(1),
      customer_request_key: null,
      customer_request_address: null,
      customer_requested_at: null,
    },
  ]);
});

test("two purchases that find the same spent request replace it once", async () => {
  const account = await openAccount();
  const failed = account.whileRefused("/customers", 500, () => account.buy(1));
  await expect(failed).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  const before = account.sentKeys("/customers").size;
  await Promise.all([account.buy(1), account.buy(2)]);
  expect(account.sentKeys("/customers").size).toBe(before + 1);
  expect(account.dodo.customers.size).toBe(1);
});

test("the database refuses half a customer request", async () => {
  const account = await openAccount();
  await account.buy(1);
  await expect(
    account.rows("UPDATE app.billing_accounts SET customer_request_address = 'one@example.com'"),
  ).rejects.toMatchObject({ code: "23514" });
});
