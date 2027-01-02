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
