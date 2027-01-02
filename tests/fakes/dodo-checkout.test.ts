import { expect, test } from "vitest";
import { createDodoCheckout } from "./dodo-checkout.ts";

const session = {
  product_cart: [{ product_id: "starter-1", quantity: 1 }],
  customer: { customer_id: "cus_offline_1" },
  billing_currency: "USD",
  return_url: "https://app.example.test/",
  cancel_url: "https://app.example.test/",
  session_expires_in_minutes: 60,
  metadata: {},
  feature_flags: {
    allow_currency_selection: false,
    allow_customer_editing_email: false,
    allow_discount_code: false,
  },
};

function startShop() {
  const shop = createDodoCheckout("https://checkout.example.test", (id) => id === "starter-1");
  const post = (path: string, body: object, key?: string) => shop.change(path, key, JSON.stringify(body));
  return { shop, post };
}

test("answers a customer and a session with every field Dodo's schema requires", async () => {
  const { shop, post } = startShop();
  const customer = { email: "jane@example.com", name: "Jane" };
  expect(await post("/customers", customer)).toEqual({
    status: 200,
    body: {
      ...customer,
      customer_id: "cus_offline_1",
      business_id: "bus_offline",
      created_at: "2026-12-30T09:00:00.000Z",
      phone_number: null,
      preferred_locale: null,
      blocked_at: null,
      blocklist_entry_id: null,
      metadata: {},
    },
  });
  expect(await post("/checkouts", session)).toEqual({
    status: 200,
    body: {
      session_id: "cks_offline_1",
      checkout_url: "https://checkout.example.test/session/cks_offline_1",
      client_secret: null,
      payment_id: null,
      publishable_key: null,
    },
  });
  expect(shop.listCustomers(new URLSearchParams({ email: "jane@example.com" })).body).toEqual({
    items: [expect.objectContaining({ customer_id: "cus_offline_1" })],
  });
  expect(shop.listCustomers(new URLSearchParams({ email: "other@example.com" })).body).toEqual({ items: [] });
});

test("refuses undocumented fields, bad addresses and unknown records", async () => {
  const { post } = startShop();
  expect(await post("/checkouts", session)).toMatchObject({ status: 404 });
  expect(await post("/checkouts", { ...session, coupon: "FREE" })).toMatchObject({ status: 422 });
  expect(await post("/checkouts", { ...session, session_expires_in_minutes: 1_441 })).toMatchObject({
    status: 422,
  });
  expect(await post("/customers", { email: "dev@localhost", name: "Dev" })).toMatchObject({ status: 422 });
  expect(await post("/refunds", {})).toBeUndefined();
});
