import { expect, test } from "vitest";
import { createCustomer, removePendingChange, scheduleRenewalChange } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { periodEnd, setupRenewalAccount } from "./renewal-changes-fixture.ts";

const openAccount = provisionedAccounts();
const proMonthly = {
  planKey: "pro" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 1800,
  usdCents: 5900,
  productId: "pro-1",
};

function makeCustomer(ctx: Awaited<ReturnType<typeof setupRenewalAccount>>) {
  return createCustomer({
    database: ctx.database,
    now: ctx.options.now,
    catalog: ctx.options.catalog,
    selling: { dodo: ctx.fake.dodo, returnUrl: "https://app.example/billing", sessionMinutes: 30 },
  });
}

test("persists and replaces a single pending_plan_changes row surfaced via createCustomer overview", async () => {
  const ctx = await setupRenewalAccount(openAccount, proMonthly);
  const customer = makeCustomer(ctx);
  const first = await scheduleRenewalChange(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000601",
    planKey: "plus",
    intervalMonths: 1,
  });
  const second = await scheduleRenewalChange(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000602",
    planKey: "starter",
    intervalMonths: 1,
  });
  expect([first.status, second.status]).toEqual(["ok", "ok"]);
  const rows = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT target_plan_key, target_usd_cents::int AS usd_cents FROM app.pending_plan_changes"),
  );
  expect(rows).toEqual([{ target_plan_key: "starter", usd_cents: 1500 }]);
  const overview = await customer.overview(ctx.tenantId);
  const pending = overview.pendingChange;
  expect([pending?.kind, pending?.planKey, pending?.intervalMonths, pending?.usdCents, pending?.status]).toEqual([
    "renewal",
    "starter",
    1,
    1500,
    "pending",
  ]);
  expect([pending?.taxIncluded, pending?.monthlyCredits, pending?.droppedOnFailure, pending?.effectiveAt]).toEqual(
    [false, 300, false, periodEnd.toISOString()],
  );
  expect(JSON.stringify(pending)).not.toContain("starter-1");
}, 30_000);

test("removePendingChange clears the row, hides it from overview, and reports false on repeat", async () => {
  const ctx = await setupRenewalAccount(openAccount, proMonthly);
  const customer = makeCustomer(ctx);
  await scheduleRenewalChange(ctx.options, ctx.tenantId, {
    requestKey: "0199f0c0-0000-7000-8000-000000000603",
    planKey: "starter",
    intervalMonths: 1,
  });
  expect(await removePendingChange(ctx.options, ctx.tenantId, "0199f0c0-0000-7000-8000-000000000604")).toEqual({
    status: "ok",
    removed: true,
  });
  expect(await removePendingChange(ctx.options, ctx.tenantId, "0199f0c0-0000-7000-8000-000000000605")).toEqual({
    status: "ok",
    removed: false,
  });
  expect((await customer.overview(ctx.tenantId)).pendingChange).toBeUndefined();
  const remaining = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT id FROM app.pending_plan_changes"),
  );
  expect(remaining).toEqual([]);
}, 30_000);
