import { expect, test, vi } from "vitest";
import { checkoutAccounts } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();
const unavailable = { code: "UPSTREAM_ERROR", retryable: true };
const hour = 3_600_000;

test.each(["/customers", "/checkouts"])("a timeout on %s and a retry end in one checkout", async (path) => {
  const account = await openAccount({ deadlineMs: 400 });
  const resume = account.dodo.pause(path);
  const sent = () => account.dodo.changes.filter((change) => change.path === path);
  const lost = expect(account.buy(1)).rejects.toMatchObject(unavailable);
  await vi.waitFor(() => expect(sent()).toHaveLength(1));
  // The database has one connection here, so this read shows that no transaction waits for Dodo.
  expect(await account.rows("SELECT status FROM app.billing_orders")).toEqual([{ status: "open" }]);
  await lost;
  const retried = account.buy(1);
  await vi.waitFor(() => expect(sent().length).toBeGreaterThan(1));
  resume();
  expect(await retried).toEqual(account.page(1));
  expect(await account.buy(1)).toEqual(account.page(1));
  expect([account.dodo.customers.size, account.dodo.sessions.size]).toEqual([1, 1]);
  expect(new Set(sent().map((change) => change.key)).size).toBe(1);
});

test("two requests at once with one key share one customer, order and checkout", async () => {
  const account = await openAccount();
  expect(await Promise.all([account.buy(1), account.buy(1)])).toEqual([account.page(1), account.page(1)]);
  expect([account.dodo.customers.size, account.dodo.sessions.size]).toEqual([1, 1]);
  expect(await account.rows("SELECT id FROM app.billing_orders")).toHaveLength(1);
});

test("two purchases at once create one customer", async () => {
  const account = await openAccount();
  const urls = (await Promise.all([account.buy(1), account.buy(2)])).map((result) =>
    result.status === "open" ? result.url : result.reason,
  );
  expect(urls.toSorted()).toEqual([account.page(1).url, account.page(2).url]);
  expect(account.dodo.customers.size).toBe(1);
});

test("a customer whose result Dodo lost is found again instead of created twice", async () => {
  const account = await openAccount();
  account.dodo.losses.add("/customers");
  expect(await account.buy(1)).toEqual(account.page(1));
  expect(account.dodo.customers.size).toBe(1);
  expect(
    await account.rows("SELECT dodo_customer_id, customer_request_address FROM app.billing_accounts"),
  ).toEqual([{ dodo_customer_id: account.customerId(1), customer_request_address: null }]);
});

test("after Dodo forgets the key, a retry looks for the customer at the address first used", async () => {
  const account = await openAccount({ deadlineMs: 400 });
  const resume = account.dodo.pause("/customers");
  await expect(account.buy(1)).rejects.toMatchObject(unavailable);
  resume();
  account.dodo.clock.now = new Date(account.dodo.clock.now.getTime() + 25 * hour);
  expect(await account.buy(2, { address: "moved@example.com" })).toEqual(account.page(1));
  expect([...account.dodo.customers.values()].map((customer) => customer.email)).toEqual([account.address]);
});

test("a customer Dodo never made is requested again with a new key and the current address", async () => {
  const account = await openAccount();
  account.dodo.refusals.set("/customers", 500);
  await expect(account.buy(1)).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  account.dodo.refusals.clear();
  expect(await account.buy(1, { address: "current@example.com" })).toEqual(account.page(1));
  expect([...account.dodo.customers.values()].map((customer) => customer.email)).toEqual(["current@example.com"]);
  const keys = account.dodo.changes.filter(({ path }) => path === "/customers").map(({ key }) => key);
  expect(new Set(keys).size).toBe(3);
});

test("another business's customer with the same address is not adopted", async () => {
  const account = await openAccount();
  const stranger = { email: account.address, name: "Stranger", metadata: { tenant_id: "another" } };
  await account.dodo.change("/customers", undefined, JSON.stringify(stranger));
  account.dodo.losses.add("/customers");
  expect(await account.buy(1)).toEqual(account.page(1));
  expect(account.session(1)?.customer).toEqual({ customer_id: account.customerId(2) });
});

test.each([400, 422, 500])(
  "a checkout that Dodo answers with %i closes, and a new request works",
  async (status) => {
    const account = await openAccount();
    account.dodo.refusals.set("/checkouts", status);
    const closed = { status: "refused", reason: "checkout_closed" };
    expect(await account.buy(1)).toEqual(closed);
    account.dodo.refusals.clear();
    expect(await account.buy(1)).toEqual(closed);
    expect(await account.buy(2)).toEqual(account.page(1));
  },
);

test.each([429, 503])(
  "a checkout that Dodo answers with %i opens on a retry with the same key",
  async (status) => {
    const account = await openAccount();
    account.dodo.refusals.set("/checkouts", status);
    await expect(account.buy(1)).rejects.toMatchObject(unavailable);
    account.dodo.refusals.clear();
    expect(await account.buy(1)).toEqual(account.page(1));
  },
);
