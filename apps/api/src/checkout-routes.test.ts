import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createLogCapture, createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const url = "/private/rpc/billing/checkout/plan";
const origin = "https://app.example.test";
const choice = { requestKey: "0199f0c0-0000-4000-8000-000000000001", planKey: "starter", intervalMonths: 1 };

/** Two signed-in owners and a catalog that sells only the monthly Starter plan, unless sales are off. */
async function openShop(name: string, newSalesAllowed = true) {
  const dodo = await startDodo();
  onTestFinished(dodo.close);
  const { logs, logger } = createLogCapture();
  const billing = { ...billingCatalogFor(), newSalesAllowed };
  const monthly = billing.plans[0]?.prices[0];
  if (monthly === undefined) throw new Error("Expected a monthly price");
  monthly.dodoProductId = "starter-1";
  const first = clerkFixture(origin, "active", `${name}one`, `user_${name}_one`);
  const second = clerkFixture(origin, "active", `${name}two`, `user_${name}_two`);
  const { api, database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: { ...defaultProductSettings, billing },
    billing: dodo.billing,
    logger,
  });
  const buy = (token: string | undefined, input: object = choice) => injectPrivateRpc(api, { url, token, input });
  return { dodo, logs, api, database, first, second, firstAccount, secondAccount, buy };
}

const openCheckoutSchema = z.object({
  json: z.object({ status: z.literal("open"), orderId: z.uuid({ version: "v7" }), url: z.string() }),
});
const page = (n: number, orderId: string) => ({
  json: {
    status: "open",
    orderId,
    url: `https://test.checkout.dodopayments.com/session/cks_offline_${n}`,
  },
});

test("each owner opens a checkout for their own account and verified address, and nothing private is logged", async () => {
  const shop = await openShop("buyers");
  const opened = await shop.buy(shop.first.workspaceToken);
  const firstOrderId = openCheckoutSchema.parse(opened.json()).json.orderId;
  expect([opened.statusCode, opened.headers["cache-control"], opened.json()]).toEqual([
    200,
    "no-store",
    page(1, firstOrderId),
  ]);
  expect((await shop.buy(shop.first.workspaceToken)).json()).toEqual(page(1, firstOrderId));
  const second = (await shop.buy(shop.second.workspaceToken)).json();
  const secondOrderId = openCheckoutSchema.parse(second).json.orderId;
  expect(second).toEqual(page(2, secondOrderId));
  expect([...shop.dodo.checkout.customers.values()]).toMatchObject([
    { email: "user_buyers_one@example.test", metadata: { tenant_id: shop.firstAccount.tenantId } },
    { email: "user_buyers_two@example.test", metadata: { tenant_id: shop.secondAccount.tenantId } },
  ]);
  const { request } = shop.dodo.checkout.sessions.get("cks_offline_1") ?? {};
  expect([request?.return_url, request?.session_expires_in_minutes]).toEqual([
    `${origin}/app/billing/checkout/return`,
    1_380,
  ]);
  const orders = await shop.database.withTenant(shop.secondAccount.tenantId, (tx) =>
    tx.execute("SELECT dodo_session_id, settings_version::int FROM app.billing_orders"),
  );
  expect(orders).toEqual([{ dodo_session_id: "cks_offline_2", settings_version: 0 }]);
  expect(shop.logs.join("")).not.toMatch(/example\.test\/session|user_buyers_one@|cks_offline|offline-dodo/u);
}, 30_000);

test("a plan without a product and a catalog with sales off are refused, and the overview says so", async () => {
  const shop = await openShop("refused");
  const token = shop.first.workspaceToken;
  const annual = await shop.buy(token, { ...choice, intervalMonths: 12 });
  expect(annual.json()).toEqual({ json: { status: "refused", reason: "not_for_sale" } });
  const read = (api: typeof shop.api, bearer: string) =>
    injectPrivateRpc(api, { url: "/private/rpc/billing/overview", token: bearer });
  expect((await read(shop.api, token)).json()).toMatchObject({
    json: { salesOpen: true, plans: [{ prices: [{ forSale: true }, { forSale: false }] }, {}, {}] },
  });
  const closed = await openShop("closed", false);
  const refusal = { json: { status: "refused", reason: "sales_closed" } };
  expect((await closed.buy(closed.first.workspaceToken)).json()).toEqual(refusal);
  expect((await read(closed.api, closed.first.workspaceToken)).json()).toMatchObject({
    json: { salesOpen: false },
  });
  expect([shop.dodo.checkout.changes, closed.dodo.checkout.changes]).toEqual([[], []]);
}, 30_000);

test("signed-out callers, foreign fields and an unreachable Dodo open nothing", async () => {
  const shop = await openShop("errors");
  expect(isPrivateRpcWritePath(url)).toBe(true);
  const anonymous = await shop.buy(undefined);
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const token = shop.first.workspaceToken;
  const foreign = { ...choice, tenantId: shop.secondAccount.tenantId };
  expect((await shop.buy(token, foreign)).statusCode).toBe(400);
  expect((await shop.buy(token, { ...choice, requestKey: "short" })).statusCode).toBe(400);
  expect(shop.dodo.checkout.changes).toEqual([]);
  shop.dodo.checkout.refusals.set("/checkouts", 503);
  expect((await shop.buy(token)).statusCode).toBe(503);
  shop.dodo.checkout.refusals.clear();
  const retried = (await shop.buy(token)).json();
  expect(retried).toEqual(page(1, openCheckoutSchema.parse(retried).json.orderId));
}, 30_000);
