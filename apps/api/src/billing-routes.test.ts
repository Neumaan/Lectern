import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { billingCatalogFor, defaultProductSettings, retainsBillingKeys } from "@acme/config";
import { publishConfigVersion } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const url = "/private/rpc/billing/overview";
const origin = "https://app.example.test";

test("a committed visibility change takes effect even while public settings delivery is pending", async () => {
  const first = clerkFixture(origin, "active", "planowner", "user_plan_owner");
  const second = clerkFixture(origin, "active", "planother", "user_plan_other");
  const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
  const { api, database, firstAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    operationsTenantId: tenantId,
  });
  const billing = billingCatalogFor();
  for (const plan of billing.plans) plan.visible = false;
  await database.withTenant(tenantId, (tx) =>
    publishConfigVersion(
      tx,
      {
        tenantId,
        actorId: firstAccount.userId,
        settings: { ...defaultProductSettings, billing },
        expectedVersion: 0,
        idempotencyKey: "hide-plans-while-pending",
      },
      retainsBillingKeys,
    ),
  );
  const response = await injectPrivateRpc(api, { url, token: second.workspaceToken });
  expect(response.json()).toMatchObject({ json: { salesOpen: false, plans: [] } });
}, 30_000);

const monthly = { intervalMonths: 1, usdCents: 1701, taxIncluded: true };
const annual = { intervalMonths: 12, usdCents: 17400, taxIncluded: false };
const base = { visible: true, monthlyCredits: 333, prices: [annual] };
const billing = {
  ...billingCatalogFor(),
  plans: [
    { ...base, key: "last", label: "Last", order: 10 },
    { ...base, key: "hidden", label: "Hidden", order: 1, visible: false },
    {
      ...base,
      key: "first",
      label: "First",
      order: 2,
      prices: [{ ...monthly, dodoProductId: "private" }, annual],
    },
  ],
};

const expectedPacks = billing.packs.map(({ key, label, credits, usdCents, taxIncluded, validDays }) => ({
  key,
  label,
  credits,
  usdCents,
  taxIncluded,
  validDays,
  forSale: false,
}));

test("owners see only visible plans in configured order, without provider or internal pricing data", async () => {
  const first = clerkFixture(origin, "active", "plansfirst", "user_plans_first");
  const second = clerkFixture(origin, "active", "planssecond", "user_plans_second");
  const { api, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: { ...defaultProductSettings, billing },
  });
  const token = first.workspaceToken;
  const response = await injectPrivateRpc(api, { url, token });
  expect([response.statusCode, response.headers["cache-control"], response.json()]).toEqual([
    200,
    "no-store",
    {
      json: {
        salesOpen: false,
        plans: [
          {
            key: "first",
            label: "First",
            monthlyCredits: 333,
            prices: [
              { ...monthly, forSale: true },
              { ...annual, forSale: false },
            ],
          },
          { key: "last", label: "Last", monthlyCredits: 333, prices: [{ ...annual, forSale: false }] },
        ],
        packs: expectedPacks,
      },
    },
  ]);
  expect(isPrivateRpcWritePath(url)).toBe(false);
  const anonymous = await injectPrivateRpc(api, { url });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const input = { tenantId: secondAccount.tenantId };
  expect((await injectPrivateRpc(api, { url, token, input })).statusCode).toBe(400);
}, 30_000);
