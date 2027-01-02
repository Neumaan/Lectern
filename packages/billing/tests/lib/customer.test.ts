import { expect, test } from "vitest";
import { checkoutAccounts } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();
const refusal = (reason: string) => ({ status: "refused", reason });

test("nothing is stored or sent for an offer that is not for sale, or while sales are off", async () => {
  const account = await openAccount();
  for (const choice of [
    { planKey: "hidden" },
    { planKey: "unlinked" },
    { planKey: "missing" },
    { intervalMonths: 3 },
  ]) {
    expect(await account.buy(1, choice)).toEqual(refusal("not_for_sale"));
  }
  account.state.catalog.newSalesAllowed = false;
  expect(await account.buy(1)).toEqual(refusal("sales_closed"));
  expect(await account.customer.overview()).toMatchObject({ salesOpen: false });
  expect(await account.rows("SELECT id FROM app.billing_orders")).toEqual([]);
  expect(account.dodo.changes).toEqual([]);
});

test("the overview lists visible plans in order and says which prices can be bought, without product IDs", async () => {
  const account = await openAccount();
  account.state.catalog.plans.reverse();
  const price = { intervalMonths: 1, usdCents: 1_500, taxIncluded: false };
  expect(await account.customer.overview()).toEqual({
    salesOpen: true,
    plans: [
      {
        key: "starter",
        label: "Starter",
        monthlyCredits: 300,
        prices: [
          { ...price, forSale: true },
          { intervalMonths: 12, usdCents: 14_400, taxIncluded: false, forSale: true },
        ],
      },
      { key: "unlinked", label: "Unlinked", monthlyCredits: 1_800, prices: [{ ...price, forSale: false }] },
    ],
    packs: [],
  });
});

test("an unresolved plan payment is visible from server-owned overview and refuses a second plan", async () => {
  const account = await openAccount();
  await account.buy(1);
  const [order] = await account.rows("SELECT id FROM app.billing_orders");
  expect(await account.customer.overview(account.tenantId)).toMatchObject({
    pendingPayment: {
      orderId: order?.["id"],
      status: "pending",
      kind: "plan",
      planKey: "starter",
      intervalMonths: 1,
    },
  });
  account.dodo.clock.now = new Date(account.dodo.clock.now.getTime() + 2 * 60 * 60_000);
  expect(await account.buy(2)).toEqual(refusal("pending_purchase"));
  expect(await account.rows("SELECT id FROM app.billing_orders")).toHaveLength(1);
  expect(account.dodo.sessions.size).toBe(1);
});

test("only a verified open Dodo session offers continuation and a verified unpaid expiry permits new terms", async () => {
  const account = await openAccount();
  const opened = await account.buy(1);
  if (opened.status !== "open") throw new Error("Expected checkout to open.");
  expect(await account.customer.orderStatus(account.tenantId, opened.orderId)).toMatchObject({
    status: "pending",
    checkoutUrl: opened.url,
  });
  const price = account.state.catalog.plans[0]?.prices[0];
  if (price === undefined) throw new Error("Expected a catalog price.");
  price.usdCents = 2_000;
  account.dodo.clock.now = new Date(account.dodo.clock.now.getTime() + 2 * 60 * 60_000);
  expect(await account.customer.orderStatus(account.tenantId, opened.orderId)).toMatchObject({
    status: "failed",
    priceChanged: true,
  });
  expect(await account.buy(2)).toEqual(account.page(2));
  expect(
    await account.rows("SELECT usd_cents::int AS cents FROM app.billing_orders ORDER BY created_at, id"),
  ).toEqual([{ cents: 1_500 }, { cents: 2_000 }]);
});
