import { isPrivateRpcWritePath, privateAccessErrors } from "@acme/api-contract";
import { createWork, grantCredits, type CreditRules } from "@acme/billing";
import { defaultProductSettings } from "@acme/config";
import { createLogger } from "@acme/logger";
import { expect, test } from "vitest";
import { z } from "zod";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

const creditsResponseSchema = z.object({
  json: z.object({
    available: z.number(),
    held: z.number(),
    batches: z.array(
      z.object({ source: z.string(), credits: z.number(), remaining: z.number(), frozen: z.boolean() }),
    ),
    history: z.object({
      entries: z.array(
        z.object({
          kind: z.string(),
          amount: z.number(),
          action: z.object({ key: z.string(), estimate: z.number(), charge: z.number().optional() }).optional(),
        }),
      ),
      next: z.string().optional(),
    }),
  }),
});

const url = "/private/rpc/billing/credits";
const origin = "https://app.example.test";
const start = new Date("2026-12-01T09:30:00.000Z");
const expiresAt = new Date("2027-01-01T09:30:00.000Z");
const rules: CreditRules = {
  version: 1,
  providerCostMicrosPerCredit: 10_000,
  minimumChargeCredits: 1,
  estimateMarginPercent: 25,
  unknownCostHoldHours: 24,
};
const steps = [
  { key: "research", expectedCostMicros: 100_000 },
  { key: "write", expectedCostMicros: 300_000 },
];

async function seedCreditsApi() {
  const first = clerkFixture(origin, "active", "creditsfirst", "user_credits_first");
  const second = clerkFixture(origin, "active", "creditssecond", "user_credits_second");
  const ctx = await createTwoAccountRpcApi({ origin, first, second, productSettings: defaultProductSettings });
  await ctx.database.withTenant(ctx.firstAccount.tenantId, (tx) =>
    grantCredits(tx, { source: "pack", key: "pack-1", credits: 200, startsAt: start, expiresAt }, start),
  );
  await ctx.database.withTenant(ctx.secondAccount.tenantId, (tx) =>
    grantCredits(tx, { source: "pack", key: "pack-2", credits: 500, startsAt: start, expiresAt }, start),
  );
  const work = createWork({
    database: ctx.database,
    logger: createLogger({ write: () => undefined }),
    now: () => start,
    rules: () => Promise.resolve(rules),
    paidAccess: () => Promise.resolve(true),
  });
  await work.hold(ctx.firstAccount.tenantId, { key: "deck-action", steps, approvedCredits: 50 });
  await work.settle(ctx.firstAccount.tenantId, "deck-action", { result: "completed" });
  return { ...ctx, first, second };
}

test("returns tenant-scoped wallet, batches and paged history with Estimate and charge", async () => {
  const { api, first, second, secondAccount } = await seedCreditsApi();
  const response = await injectPrivateRpc(api, { url, token: first.workspaceToken, input: { limit: 2 } });
  expect([response.statusCode, response.headers["cache-control"]]).toEqual([200, "no-store"]);
  const body = creditsResponseSchema.parse(response.json());
  expect([body.json.available, body.json.held]).toEqual([160, 0]);
  expect(body.json.batches).toMatchObject([{ source: "pack", credits: 200, remaining: 160, frozen: false }]);
  expect(body.json.history.entries).toMatchObject([
    { kind: "charge", amount: -40, action: { key: "deck-action", estimate: 40, charge: 40 } },
    { kind: "release", amount: 50, action: { key: "deck-action", estimate: 40, charge: 40 } },
  ]);

  const next = await injectPrivateRpc(api, {
    url,
    token: first.workspaceToken,
    input: { limit: 5, before: body.json.history.next },
  });
  const nextBody = creditsResponseSchema.parse(next.json());
  expect([next.statusCode, nextBody.json.history.entries.map((e) => e.kind), nextBody.json.history.next]).toEqual([
    200,
    ["hold", "grant"],
    undefined,
  ]);

  const otherBody = creditsResponseSchema.parse(
    (await injectPrivateRpc(api, { url, token: second.workspaceToken })).json(),
  );
  expect([otherBody.json.available, otherBody.json.batches.length]).toEqual([500, 1]);
  expect(isPrivateRpcWritePath(url)).toBe(false);
  const anonymous = await injectPrivateRpc(api, { url });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const bad = { url, token: first.workspaceToken, input: { tenantId: secondAccount.tenantId } };
  expect((await injectPrivateRpc(api, bad)).statusCode).toBe(400);
}, 30_000);
