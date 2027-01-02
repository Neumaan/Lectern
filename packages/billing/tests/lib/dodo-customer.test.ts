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
  expect(account.sentKeys(path).size).toBe(1);
});

test("two requests at once with one key share one customer, order and checkout", async () => {
  const account = await openAccount();
  expect(await Promise.all([account.buy(1), account.buy(1)])).toEqual([account.page(1), account.page(1)]);
  expect([account.dodo.customers.size, account.dodo.sessions.size]).toEqual([1, 1]);
  expect(await account.rows("SELECT id FROM app.billing_orders")).toHaveLength(1);
});

test("two plan purchases at once create one customer and refuse a duplicate", async () => {
  const account = await openAccount();
  const urls = (await Promise.all([account.buy(1), account.buy(2)])).map((result) =>
    result.status === "open" ? result.url : result.reason,
  );
  expect(urls.toSorted()).toEqual(["pending_purchase", account.page(1).url].toSorted());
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

test("an expired unresolved order refuses a new key without creating another customer", async () => {
  const account = await openAccount({ deadlineMs: 400 });
  const resume = account.dodo.pause("/customers");
  await expect(account.buy(1)).rejects.toMatchObject(unavailable);
  resume();
  account.dodo.clock.now = new Date(account.dodo.clock.now.getTime() + 25 * hour);
  const customers = [...account.dodo.customers.values()];
  expect(await account.buy(2, { address: "moved@example.com" })).toEqual({
    status: "refused",
    reason: "pending_purchase",
  });
  expect(await account.buy(1)).toEqual({ status: "refused", reason: "checkout_closed" });
  expect([...account.dodo.customers.values()]).toEqual(customers);
});

test("a customer Dodo never made is requested again with a new key and the current address", async () => {
  const account = await openAccount();
  await expect(account.failCustomerCreate()).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  expect(await account.buy(1, { address: "current@example.com" })).toEqual(account.page(1));
  expect([...account.dodo.customers.values()].map((customer) => customer.email)).toEqual(["current@example.com"]);
  expect(account.sentKeys("/customers").size).toBe(3);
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
    const closed = { status: "refused", reason: "checkout_closed" };
    expect(await account.whileRefused("/checkouts", status, () => account.buy(1))).toEqual(closed);
    expect(await account.buy(1)).toEqual(closed);
    expect(await account.buy(2)).toEqual(account.page(1));
  },
);

test.each([429, 503])(
  "a checkout that Dodo answers with %i opens on a retry with the same key",
  async (status) => {
    const account = await openAccount();
    const refused = account.whileRefused("/checkouts", status, () => account.buy(1));
    await expect(refused).rejects.toMatchObject(unavailable);
    expect(await account.buy(1)).toEqual(account.page(1));
  },
);

test("syncs notice address to the database and Dodo, retrying on the next overview after an outage", async () => {
  const account = await openAccount();
  expect(await account.buy(1)).toEqual(account.page(1));
  expect(await account.rows("SELECT notice_address FROM app.billing_accounts")).toEqual([
    { notice_address: account.address },
  ]);

  const customerId = account.customerId(1);
  const moved = "moved@example.com";
  const failed = await account.whileRefused(`/customers/${customerId}`, 503, () =>
    account.customer.syncBillingAddress(account.tenantId, moved),
  );
  expect(failed).toEqual({ synced: false });
  expect(await account.rows("SELECT notice_address FROM app.billing_accounts")).toEqual([
    { notice_address: moved },
  ]);
  expect(account.dodo.customers.get(customerId)?.email).toBe(account.address);

  await account.customer.overview(account.tenantId, moved);
  expect(account.dodo.customers.get(customerId)?.email).toBe(moved);
});
