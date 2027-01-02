import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import type { Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { insertStarterPlanOrder, seedDodoStarterRecords, syncDodoPayment } from "./tests/billing-helpers.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const url = "/private/rpc/billing/card/update";
const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const requestKey = "0199f0c0-0000-7000-8000-000000000801";

async function seedLiveSub(database: Database, dodo: Awaited<ReturnType<typeof startDodo>>, tenantId: TenantId) {
  const start = new Date("2027-01-10T09:00:00.000Z");
  const end = new Date("2027-02-10T09:00:00.000Z");
  const orderId = await insertStarterPlanOrder({
    database,
    tenantId,
    now: start,
    requestKey: "0199f0c0-0000-7000-8000-000000000800",
  });
  const customer = { customer_id: "cus_api_card", email: "buyer@example.com", name: "Buyer" };
  seedDodoStarterRecords({
    dodo,
    tenantId,
    orderId,
    subscriptionId: "sub_api_card",
    paymentId: "pay_api_card",
    customer,
    start,
    end,
  });
  await syncDodoPayment({ database, operationsTenantId, dodo, paymentId: "pay_api_card", now: start });
}

test("card update route is authenticated, write-limited, strict about inputs, and isolated per tenant", async () => {
  const first = clerkFixture(origin, "active", "cardowner", "user_card_owner");
  const second = clerkFixture(origin, "active", "cardother", "user_card_other");
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { api, database, firstAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    operationsTenantId,
    billing: dodo.billing,
  });
  expect(isPrivateRpcWritePath(url)).toBe(true);
  const anonymous = await injectPrivateRpc(api, { url, input: { requestKey } });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  expect(
    (await injectPrivateRpc(api, { url, token: first.workspaceToken, input: { requestKey, cardNumber: "4242" } }))
      .statusCode,
  ).toBe(400);
  await seedLiveSub(database, dodo, firstAccount.tenantId);
  const otherReply = await injectPrivateRpc(api, {
    url,
    token: second.workspaceToken,
    input: { requestKey: "0199f0c0-0000-7000-8000-000000000802" },
  });
  expect([otherReply.statusCode, otherReply.json()]).toEqual([
    200,
    { json: { status: "refused", reason: "no_subscription" } },
  ]);
  const ownerReply = await injectPrivateRpc(api, { url, token: first.workspaceToken, input: { requestKey } });
  expect([ownerReply.statusCode, ownerReply.headers["cache-control"]]).toEqual([200, "no-store"]);
  const body = z
    .object({ json: z.object({ status: z.literal("open"), url: z.string() }) })
    .parse(ownerReply.json()).json;
  expect(body.url.startsWith(`${dodo.options.checkoutOrigin}/update-payment-method/`)).toBe(true);
  expect(dodo.records.paymentMethodUpdates[0]?.returnUrl).toBe(`${origin}/app/billing`);
}, 30_000);
