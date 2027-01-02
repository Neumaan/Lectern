import { UpstreamFailure } from "@acme/errors";
import { expect, test } from "vitest";
import {
  previewMonthlyUpgrade,
  removePendingChange,
  scheduleRenewalChange,
  startMonthlyUpgrade,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { changeTime, periodEnd, setupRenewalAccount } from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
const plusMonthly = { planKey: "plus", intervalMonths: 1 } as const;
const starterMonthly = {
  planKey: "starter" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 300,
  usdCents: 1500,
  productId: "starter-1",
};

test("previewMonthlyUpgrade rejects non-USD currency and tax exceeding total amount", async () => {
  const ctx = await setupRenewalAccount(openAccount, starterMonthly);
  ctx.fake.setPreview({ total_amount: 3190, tax: 290, currency: "EUR" });
  await expect(previewMonthlyUpgrade(ctx.options, ctx.tenantId, plusMonthly)).rejects.toMatchObject({
    name: UpstreamFailure.name,
    code: "UPSTREAM_ERROR",
    retryable: false,
  });
  ctx.fake.setPreview({ total_amount: 1000, tax: 1200, currency: "USD" });
  await expect(previewMonthlyUpgrade(ctx.options, ctx.tenantId, plusMonthly)).rejects.toMatchObject({
    name: UpstreamFailure.name,
    code: "UPSTREAM_ERROR",
    retryable: false,
  });
}, 30_000);

test("startMonthlyUpgrade rejects action_required payment_link on a non-Dodo origin", async () => {
  const ctx = await setupRenewalAccount(openAccount, starterMonthly);
  ctx.fake.setChangeMode({
    kind: "action_required",
    paymentId: "pay_bad_origin",
    paymentLink: "https://evil.example/pay/123",
  });
  await expect(
    startMonthlyUpgrade(ctx.options, ctx.tenantId, {
      requestKey: "0199f0c0-0000-7000-8000-000000000701",
      ...plusMonthly,
    }),
  ).rejects.toMatchObject({
    name: UpstreamFailure.name,
    code: "UPSTREAM_ERROR",
    retryable: false,
  });
  const pendingRows = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT status, action_url FROM app.pending_plan_changes"),
  );
  expect(pendingRows).toEqual([{ status: "pending", action_url: null }]);
}, 30_000);

test("scheduleRenewalChange sends effective_at POST and removePendingChange treats Dodo 404 as removed", async () => {
  const { tenantId, database, subscriptionId, subDodoId, fake, options } = await setupRenewalAccount(openAccount);
  const requestKey = "0199f0c0-0000-7000-8000-000000000702";
  const scheduled = await scheduleRenewalChange(options, tenantId, {
    requestKey,
    planKey: "starter",
    intervalMonths: 1,
  });
  expect(scheduled.status).toBe("ok");
  const postCall = fake.requests.find(
    (req) => req.method === "POST" && req.path === `/subscriptions/${subDodoId}/change-plan`,
  );
  expect(postCall?.idempotencyKey).toBe(`renewal-${subscriptionId}-${requestKey}`);
  expect(JSON.parse(postCall?.body ?? "{}")).toEqual({
    product_id: "starter-1",
    quantity: 1,
    proration_billing_mode: "full_immediately",
    effective_at: periodEnd.toISOString(),
  });
  fake.scheduled.delete(subDodoId);
  const removed = await removePendingChange(options, tenantId, "0199f0c0-0000-7000-8000-000000000703");
  expect(removed).toEqual({ status: "ok", removed: true });
  const deletePath = `/subscriptions/${subDodoId}/change-plan/scheduled`;
  expect(fake.requests.some((req) => req.method === "DELETE" && req.path === deletePath)).toBe(true);
  const remaining = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT id FROM app.pending_plan_changes"),
  );
  expect(remaining).toEqual([]);
  expect(changeTime < periodEnd).toBe(true);
}, 30_000);
