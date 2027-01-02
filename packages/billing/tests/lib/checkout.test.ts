import { expect, test } from "vitest";
import { checkoutAccounts, plansOf } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();
const terms = `SELECT kind, offer_key, interval_months::int, usd_cents::int, tax_included, credits::int,
  dodo_product_id, settings_version::int, dodo_session_id, status FROM app.billing_orders ORDER BY id`;
const refusal = (reason: string) => ({ status: "refused", reason });

test("a first purchase stores the offer, creates the customer and opens a locked-down session", async () => {
  const account = await openAccount();
  expect(await account.buy(1)).toEqual(account.page(1));
  const order = {
    kind: "plan",
    offer_key: "starter",
    interval_months: 1,
    usd_cents: 1_500,
    tax_included: false,
    credits: 300,
    dodo_product_id: "starter-1",
    settings_version: 4,
    dodo_session_id: account.sessionId(1),
    status: "open",
  };
  expect(await account.rows(terms)).toEqual([order]);
  const { tenantId, address } = account;
  expect([...account.dodo.customers.values()]).toEqual([
    expect.objectContaining({ email: address, name: address, metadata: { tenant_id: tenantId } }),
  ]);
  const [stored] = await account.rows("SELECT id FROM app.billing_orders");
  expect(account.session(1)).toEqual({
    product_cart: [{ product_id: "starter-1", quantity: 1 }],
    customer: { customer_id: account.customerId(1) },
    billing_currency: "USD",
    return_url: "https://app.example.test/app/billing",
    cancel_url: "https://app.example.test/app/billing",
    session_expires_in_minutes: 60,
    metadata: { order_id: stored?.["id"], tenant_id: tenantId },
    feature_flags: {
      allow_currency_selection: false,
      allow_customer_editing_email: false,
      allow_discount_code: false,
    },
  });
});

test("a repeated request keeps its session and terms after the catalog changes, and a new one takes the new terms", async () => {
  const account = await openAccount();
  expect(await account.buy(1)).toEqual(account.page(1));
  account.state.catalog = plansOf(5);
  for (const plan of account.state.catalog.plans) {
    plan.prices = [{ intervalMonths: 1, usdCents: 2_000, taxIncluded: true, dodoProductId: "plus-1" }];
  }
  expect(await account.buy(1)).toEqual(account.page(1));
  expect(account.dodo.changes).toHaveLength(2);
  await account.rows("UPDATE app.billing_orders SET status = 'closed', settled_at = expires_at");
  expect(await account.buy(2)).toEqual(account.page(2));
  expect(await account.rows(terms)).toMatchObject([
    { usd_cents: 1_500, tax_included: false, settings_version: 4, dodo_product_id: "starter-1" },
    { usd_cents: 2_000, tax_included: true, settings_version: 5, dodo_product_id: "plus-1" },
  ]);
  expect(account.dodo.customers.size).toBe(1);
  expect(account.session(2)?.customer).toEqual({ customer_id: account.customerId(1) });
});

test("a request key cannot be reused for another choice", async () => {
  const account = await openAccount();
  await account.buy(1);
  const reused = { code: "VALIDATION_ERROR", fields: ["requestKey"] };
  await expect(account.buy(1, { intervalMonths: 12 })).rejects.toMatchObject(reused);
  await expect(account.buy(1, { planKey: "unlinked" })).rejects.toMatchObject(reused);
  expect(account.dodo.sessions.size).toBe(1);
});

test("switching sales off also stops a checkout that was already open", async () => {
  const account = await openAccount();
  await account.buy(1);
  account.state.catalog.newSalesAllowed = false;
  expect(await account.buy(1)).toEqual(refusal("sales_closed"));
});

test("a checkout is not handed out once its time is over", async () => {
  const account = await openAccount();
  const { clock } = account.dodo;
  const opened = clock.now.getTime();
  await account.buy(1);
  clock.now = new Date(opened + 60 * 60_000 - 1);
  expect(await account.buy(1)).toEqual(account.page(1));
  clock.now = new Date(opened + 60 * 60_000);
  expect(await account.buy(1)).toEqual(refusal("checkout_closed"));
  expect(await account.rows(terms)).toMatchObject([{ status: "open" }]);
  expect(await account.buy(2)).toEqual(refusal("pending_purchase"));
});

test("a page that is not Dodo's over https is refused and closes the order", async () => {
  const account = await openAccount();
  const hostile = [
    "https://evil.example",
    "http://test.checkout.dodopayments.com",
    "https://test.checkout.dodopayments.com.evil.example",
    "https://test.checkout.dodopayments.com@evil.example",
  ];
  for (const [index, origin] of hostile.entries()) {
    account.dodo.page.origin = origin;
    expect(await account.buy(index)).toEqual(refusal("checkout_closed"));
  }
  const closed = { status: "closed", dodo_session_id: null };
  expect(await account.rows(terms)).toMatchObject(hostile.map(() => closed));
});
