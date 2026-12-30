import { expect, test } from "vitest";
import type { Outcome } from "../../index.ts";
import { creditAccounts, rules, steps } from "../credit-fixture.ts";

const createAccount = creditAccounts();

test.each([
  { name: "adds the margin and rounds up", costs: [100_000, 300_000], estimate: 40, amount: 50 },
  { name: "rounds the total once", costs: [15_000, 15_000], estimate: 3, amount: 4 },
  { name: "charges the minimum for tiny work", costs: [1], estimate: 1, amount: 2 },
  { name: "rounds one millionth above a credit up", costs: [10_001], estimate: 2, amount: 3 },
])("a quote $name", async ({ costs, estimate, amount }) => {
  const { work } = await createAccount();
  const quoted = costs.map((expectedCostMicros, index) => ({ key: `step-${index}`, expectedCostMicros }));
  expect(await work.quote(quoted)).toEqual({ estimate, amount });
});

test("a quote uses the rate, minimum and margin of the published settings", async () => {
  const { work, state } = await createAccount();
  state.rules = {
    ...rules,
    providerCostMicrosPerCredit: 20_000,
    minimumChargeCredits: 30,
    estimateMarginPercent: 10,
  };
  expect(await work.quote(steps)).toEqual({ estimate: 30, amount: 33 });
});

test.each([
  { name: "no steps", invalid: [] },
  { name: "a repeated step", invalid: [steps[0], steps[0]].flatMap((step) => step ?? []) },
  { name: "a fractional cost", invalid: [{ key: "a", expectedCostMicros: 0.5 }] },
  { name: "a negative cost", invalid: [{ key: "a", expectedCostMicros: -1 }] },
])("a quote refuses $name", async ({ invalid }) => {
  const { work } = await createAccount();
  await expect(work.quote(invalid)).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["steps"] });
});

const usage = (research: number, write?: number) => [
  { step: "research", costMicros: research },
  ...(write === undefined ? [] : [{ step: "write", costMicros: write }]),
];

type Row = { name: string; started: string[]; outcome: Outcome; charge: number };
const both = ["research", "write"];
/** The spec's settlement table for an Estimate of 40 and a hold of 50. Unknown cost is in holds.test.ts. */
const settlementTable: Row[] = [
  {
    name: "completed with usage charges the usage",
    started: both,
    outcome: { result: "completed", usage: usage(95_000, 240_500) },
    charge: 34,
  },
  {
    name: "completed without usage charges the Estimate",
    started: both,
    outcome: { result: "completed" },
    charge: 40,
  },
  {
    name: "failed without provider cost charges nothing",
    started: ["research"],
    outcome: { result: "failed_without_cost" },
    charge: 0,
  },
  {
    name: "failed with cost and usage charges the usage",
    started: ["research"],
    outcome: { result: "failed_with_cost", usage: usage(72_000) },
    charge: 8,
  },
  {
    name: "failed with cost and no usage charges the Estimate",
    started: ["research"],
    outcome: { result: "failed_with_cost" },
    charge: 40,
  },
  {
    name: "usage reported only for a step that never started leaves the Estimate",
    started: ["research"],
    outcome: { result: "failed_with_cost", usage: [{ step: "write", costMicros: 20_000 }] },
    charge: 40,
  },
  {
    name: "cancelled with usage charges the usage of started steps",
    started: ["research"],
    outcome: { result: "cancelled", usage: usage(100_001, 300_000) },
    charge: 11,
  },
  {
    name: "cancelled without usage charges the estimate of started steps",
    started: ["research"],
    outcome: { result: "cancelled" },
    charge: 10,
  },
  { name: "cancelled before any step charges nothing", started: [], outcome: { result: "cancelled" }, charge: 0 },
];

test.each(settlementTable)("$name", async ({ started, outcome, charge }) => {
  const account = await createAccount();
  const { tenantId, work } = account;
  await account.grant("pack", 100);
  await work.hold(tenantId, { key: "deck", steps, approvedCredits: 50 });
  expect(await account.wallet()).toMatchObject({ available: 50, held: 50 });
  for (const step of started) expect(await work.startStep(tenantId, "deck", step)).toBe(true);

  const settled = await work.settle(tenantId, "deck", outcome);
  expect(settled).toMatchObject({ actionKey: "deck", status: "settled", estimate: 40, amount: 50, charge });
  expect(await account.wallet()).toMatchObject({ available: 100 - charge, held: 0 });
  expect(await account.entries()).toEqual([
    "grant 100 pack",
    "hold -50 pack",
    "release 50 pack",
    ...(charge > 0 ? [`charge -${charge} pack`] : []),
  ]);
  expect(account.logs).toEqual([]);
});

/** Settles a two-step action after both steps started and returns its charge. */
async function chargeFor(expected: [number, number], outcome: Outcome) {
  const account = await createAccount();
  await account.grant("pack", 1_000);
  const [research, write] = expected;
  const priced = [
    { key: "research", expectedCostMicros: research },
    { key: "write", expectedCostMicros: write },
  ];
  await account.work.hold(account.tenantId, { key: "deck", steps: priced, approvedCredits: 1_000 });
  for (const step of both) await account.work.startStep(account.tenantId, "deck", step);
  return (await account.work.settle(account.tenantId, "deck", outcome)).charge;
}

test.each(["completed", "failed_with_cost", "cancelled"] as const)(
  "%s with usage for one step adds the estimate of the other and rounds once",
  async (result) => {
    // 95,000 + 304,000 is 39.9 credits. Rounding each step first would give 10 + 31.
    expect(await chargeFor([100_000, 304_000], { result, usage: usage(95_000) })).toBe(40);
  },
);

test("the minimum applies to any charge above zero, and reported usage of zero is free", async () => {
  expect(await chargeFor([100_000, 300_000], { result: "completed", usage: usage(0, 1) })).toBe(1);
  expect(await chargeFor([100_000, 300_000], { result: "completed", usage: usage(0, 0) })).toBe(0);
});
