import { expect, test } from "vitest";
import { checkoutAccounts, requestKey } from "../checkout-fixture.ts";

const openAccount = checkoutAccounts();
const terms = `SELECT kind, offer_key, interval_months::int, usd_cents::int, tax_included, credits::int,
  dodo_product_id, settings_version::int, dodo_session_id, status FROM app.billing_orders ORDER BY id`;

test("one account cannot read, change or use another account's order", async () => {
  const [first, second] = [await openAccount(), await openAccount()];
  await first.buy(1);
  expect(await second.rows(terms)).toEqual([]);
  expect(
    await second.rows("UPDATE app.billing_orders SET status = 'paid', settled_at = now() RETURNING id"),
  ).toEqual([]);
  await expect(
    second.rows(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES ($1, $2, 'plan', 'starter', 1, 100, false, 1, 'pdt', 1, now(), now() + interval '1 hour')`,
      [first.tenantId, requestKey(9)],
    ),
  ).rejects.toMatchObject({ code: "42501" });
  expect(await second.buy(1, { intervalMonths: 12 })).toEqual(second.page(1));
  expect(await first.rows(terms)).toMatchObject([{ interval_months: 1, status: "open" }]);
  expect(await second.rows(terms)).toMatchObject([{ interval_months: 12, status: "open" }]);
});

test("the application role cannot rewrite the offered terms or remove an order", async () => {
  const account = await openAccount();
  await account.buy(1);
  for (const sql of [
    "UPDATE app.billing_orders SET usd_cents = 1",
    "UPDATE app.billing_orders SET credits = 99999",
    "UPDATE app.billing_orders SET dodo_product_id = 'other'",
    "DELETE FROM app.billing_orders",
  ]) {
    await expect(account.rows(sql)).rejects.toMatchObject({ code: "42501" });
  }
});
