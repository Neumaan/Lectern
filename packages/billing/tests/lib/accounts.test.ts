import { expect, test } from "vitest";
import { lockAccount, requestCustomer, saveCustomer } from "../../lib/accounts.ts";
import { checkoutAccounts } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();

test("an account keeps its first Dodo customer and forgets the request for it", async () => {
  const account = await openAccount();
  const now = account.dodo.clock.now;
  const asked = await account.inTenant((tx) => requestCustomer(tx, { address: "first@example.com", now }));
  const again = await account.inTenant((tx) => requestCustomer(tx, { address: "second@example.com", now }));
  expect(again).toEqual(asked);
  expect(again).toMatchObject({ request: { address: "first@example.com", requestedAt: now } });
  expect(await account.inTenant((tx) => saveCustomer(tx, account.customerId(1)))).toBe(account.customerId(1));
  expect(await account.inTenant((tx) => saveCustomer(tx, account.customerId(2)))).toBe(account.customerId(1));
  expect(await account.inTenant(lockAccount)).toEqual({ customerId: account.customerId(1), request: undefined });
});

test("only the caller that names the spent key replaces the request", async () => {
  const account = await openAccount();
  const now = account.dodo.clock.now;
  const ask = (spentKey?: string) =>
    account.inTenant((tx) => requestCustomer(tx, { address: "one@example.com", now, spentKey }));
  const keyOf = (asked: Awaited<ReturnType<typeof ask>>) =>
    asked.customerId === undefined ? asked.request.key : undefined;
  const first = keyOf(await ask());
  const second = keyOf(await ask(first));
  expect(second).not.toBe(first);
  expect(keyOf(await ask(first))).toBe(second);
});

test("the database refuses half a customer request", async () => {
  const account = await openAccount();
  await account.inTenant(lockAccount);
  await expect(
    account.rows("UPDATE app.billing_accounts SET customer_request_address = 'one@example.com'"),
  ).rejects.toMatchObject({ code: "23514" });
});
