import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { defaultProductSettings, ONBOARDING_MEDIA_TYPE } from "@acme/config";
import type { Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { insertStarterPlanOrder, seedDodoStarterRecords, syncDodoPayment } from "./tests/billing-helpers.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";

const url = "/private/rpc/billing/orderStatus";
const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const missingOrderId = "0199f0c0-0000-7000-8000-000000009999";

async function seedPaidOrder(params: {
  database: Database;
  dodo: Awaited<ReturnType<typeof startDodo>>;
  tenantId: TenantId;
  orderId: string;
  now: Date;
}) {
  const end = new Date(params.now.getTime() + 30 * 24 * 60 * 60_000);
  const customer = { customer_id: "cus_api_order", email: "buyer@example.com", name: "Buyer" };
  seedDodoStarterRecords({
    dodo: params.dodo,
    tenantId: params.tenantId,
    orderId: params.orderId,
    subscriptionId: "sub_api_order",
    paymentId: "pay_api_order",
    customer,
    start: params.now,
    end,
  });
  await syncDodoPayment({
    database: params.database,
    operationsTenantId,
    dodo: params.dodo,
    paymentId: "pay_api_order",
    now: params.now,
  });
}

async function fetchValidationAndIsolation(
  api: Parameters<typeof injectPrivateRpc>[0],
  tokens: { first: string; second: string },
  orderId: string,
  otherTenantId: TenantId,
) {
  const sharedHeaders = { "x-request-id": "req-isolation-check" };
  const anonymous = await injectPrivateRpc(api, { url, input: { orderId } });
  const tenantReply = await injectPrivateRpc(api, {
    url,
    token: tokens.first,
    input: { orderId, tenantId: otherTenantId },
  });
  const badIdReply = await injectPrivateRpc(api, { url, token: tokens.first, input: { orderId: "not-a-uuid" } });
  const otherReply = await injectPrivateRpc(api, {
    url,
    token: tokens.second,
    input: { orderId },
    headers: sharedHeaders,
  });
  const missingReply = await injectPrivateRpc(api, {
    url,
    token: tokens.second,
    input: { orderId: missingOrderId },
    headers: sharedHeaders,
  });
  return {
    anonymousStatus: anonymous.statusCode,
    anonymousBody: anonymous.json(),
    tenantStatus: tenantReply.statusCode,
    badIdStatus: badIdReply.statusCode,
    otherStatus: otherReply.statusCode,
    missingStatus: missingReply.statusCode,
    otherBody: otherReply.json(),
    missingBody: missingReply.json(),
  };
}

async function fetchOrderStatusTransitions(
  api: Parameters<typeof injectPrivateRpc>[0],
  token: string,
  orderId: string,
  seedPaid: () => Promise<void>,
) {
  const pendingReply = await injectPrivateRpc(api, {
    url,
    token,
    input: { orderId },
    headers: { accept: ONBOARDING_MEDIA_TYPE },
  });
  await seedPaid();
  const confirmedReply = await injectPrivateRpc(api, {
    url,
    token,
    input: { orderId },
    headers: { accept: ONBOARDING_MEDIA_TYPE },
  });
  return {
    pending: [pendingReply.statusCode, pendingReply.headers["cache-control"], pendingReply.json()],
    confirmed: [confirmedReply.statusCode, confirmedReply.json()],
  };
}

async function setupOrderStatusFixture() {
  const first = clerkFixture(origin, "active", "orderowner", "user_order_owner");
  const second = clerkFixture(origin, "active", "orderother", "user_order_other");
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { api, database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    operationsTenantId,
    billing: dodo.billing,
  });
  const now = new Date();
  const orderId = await insertStarterPlanOrder({
    database,
    tenantId: firstAccount.tenantId,
    now,
    requestKey: "0199f0c0-0000-7000-8000-000000000900",
    sessionId: "cks_api_order_1",
    checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_api_order_1",
  });
  return { api, database, dodo, first, second, firstAccount, secondAccount, orderId, now };
}

test("order status route requires auth, validates input, isolates tenants with identical 404, and leaks no internal fields", async () => {
  const fixture = await setupOrderStatusFixture();
  const { api, database, dodo, first, second, firstAccount, secondAccount, orderId, now } = fixture;
  const checks = await fetchValidationAndIsolation(
    api,
    { first: first.workspaceToken, second: second.workspaceToken },
    orderId,
    secondAccount.tenantId,
  );
  expect([isPrivateRpcWritePath(url), checks.anonymousStatus, checks.anonymousBody]).toEqual([
    true,
    401,
    privateAccessErrors.unauthorized,
  ]);
  expect([checks.tenantStatus, checks.badIdStatus, checks.otherStatus, checks.missingStatus]).toEqual([
    400, 400, 404, 404,
  ]);
  expect(checks.otherBody).toEqual(checks.missingBody);
  const { pending, confirmed } = await fetchOrderStatusTransitions(api, first.workspaceToken, orderId, () =>
    seedPaidOrder({ database, dodo, tenantId: firstAccount.tenantId, orderId, now }),
  );
  const expectedBase = { orderId, kind: "plan", planKey: "starter", intervalMonths: 1 };
  expect(pending).toEqual([200, "no-store", { json: { ...expectedBase, status: "pending" } }]);
  expect(confirmed).toEqual([200, { json: { ...expectedBase, status: "confirmed", initialSubscription: true } }]);
}, 30_000);

test("first creation is claimed once across simultaneous tabs only by the confirmed first order's owner", async () => {
  const { api, database, dodo, first, second, firstAccount, orderId, now } = await setupOrderStatusFixture();
  const claimUrl = "/private/rpc/billing/claimFirstCreation";
  const claim = (token: string) => injectPrivateRpc(api, { url: claimUrl, token, input: { orderId } });
  expect((await claim(first.workspaceToken)).json()).toEqual({ json: { claimed: false } });
  await seedPaidOrder({ database, dodo, tenantId: firstAccount.tenantId, orderId, now });
  expect((await claim(second.workspaceToken)).json()).toEqual({ json: { claimed: false } });
  const claimResponseSchema = z.object({ json: z.object({ claimed: z.boolean() }) });
  const results = await Promise.all([claim(first.workspaceToken), claim(first.workspaceToken)]);
  const claimedFlags = results
    .map((reply) => claimResponseSchema.parse(reply.json()).json.claimed)
    .toSorted((a, b) => Number(a) - Number(b));
  expect(claimedFlags).toEqual([false, true]);
  expect((await claim(first.workspaceToken)).json()).toEqual({ json: { claimed: false } });
  expect(
    await database.withTenant(firstAccount.tenantId, (tx) =>
      tx.execute("SELECT first_creation_opened, dismissed FROM app.creation_guidance"),
    ),
  ).toEqual([{ first_creation_opened: true, dismissed: false }]);
}, 30_000);
