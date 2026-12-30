import { expect, test } from "vitest";
import * as fc from "fast-check";
import { correctCredits, reversePayment, setPaymentFrozen } from "../../index.ts";
import { creditAccounts, daysLater, start, type CreditAccount } from "../credit-fixture.ts";

const createAccount = creditAccounts();

const action = (key: string, credits: number) => ({
  key,
  steps: [{ key: "only", expectedCostMicros: credits * 10_000 }],
  approvedCredits: credits,
});
/** Holds and settles exactly this many credits, without a margin. */
async function hold(account: CreditAccount, key: string, credits: number) {
  account.state.rules = { ...account.state.rules, estimateMarginPercent: 0 };
  return account.work.hold(account.tenantId, action(key, credits));
}

test("a source key grants once, even when two grants arrive together", async () => {
  const account = await createAccount();
  const granted = await Promise.all([account.grant("payment-1", 100), account.grant("payment-1", 100)]);
  expect(granted.filter(Boolean)).toHaveLength(1);
  expect(await account.grant("payment-1", 900)).toBe(false);
  expect(await account.grant("payment-1", 300, { source: "upgrade" })).toBe(true);
  expect(await account.entries()).toEqual(["grant 100 payment-1", "grant 300 payment-1"]);
  expect((await account.wallet()).available).toBe(400);
});

test("a batch counts from its start and expires once at its cutoff", async () => {
  const account = await createAccount();
  await account.grant("month", 100, { startsAt: daysLater(1), expiresAt: daysLater(2) });
  expect((await account.wallet()).available).toBe(0);
  account.state.now = daysLater(1);
  expect((await account.wallet()).available).toBe(100);
  account.state.now = new Date(daysLater(2).getTime() - 1);
  expect((await account.wallet()).available).toBe(100);
  account.state.now = daysLater(2);
  const expired = { available: 0, held: 0, checking: [], batches: [] };
  expect([await account.wallet(), await account.wallet()]).toEqual([expired, expired]);
  expect(await account.entries()).toEqual(["grant 100 month", "expiry -100 month"]);
});

test("a dispute freezes one payment's unused credits and a win restores them", async () => {
  const account = await createAccount();
  await account.grant("disputed", 100, { paymentId: "pay_1", expiresAt: daysLater(1) });
  await account.grant("other", 30, { paymentId: "pay_2" });
  await hold(account, "before", 40);
  const freeze = (frozen: boolean) => account.inTenant((tx) => setPaymentFrozen(tx, "pay_1", frozen, start));
  await freeze(true);
  await freeze(true);
  expect(await hold(account, "too-many", 31)).toEqual({
    status: "refused",
    reason: "insufficient_credits",
    available: 30,
    needed: 31,
  });
  await account.work.settle(account.tenantId, "before", { result: "failed_without_cost" });
  expect(await account.wallet()).toMatchObject({
    available: 30,
    batches: [
      { source: "pack", credits: 100, remaining: 100, frozen: true },
      { source: "pack", credits: 30, remaining: 30, frozen: false },
    ],
  });
  await freeze(false);
  expect((await account.wallet()).available).toBe(130);
  await freeze(true);
  account.state.now = daysLater(1);
  expect((await account.wallet()).batches).toHaveLength(1);
});

test("a reversal removes unused credits once, and held credits when they return", async () => {
  const account = await createAccount();
  await account.grant("refunded", 100, { paymentId: "pay_1" });
  await hold(account, "spent", 20);
  await account.work.settle(account.tenantId, "spent", { result: "completed" });
  await hold(account, "running", 50);
  const reverse = () => account.inTenant((tx) => reversePayment(tx, "pay_1", start));
  await reverse();
  await reverse();
  await account.work.startStep(account.tenantId, "running", "only");
  await account.work.settle(account.tenantId, "running", {
    result: "cancelled",
    usage: [{ step: "only", costMicros: 150_000 }],
  });
  await account.inTenant((tx) => setPaymentFrozen(tx, "pay_1", false, start));
  expect((await account.wallet()).available).toBe(0);
  expect((await account.entries()).slice(4)).toEqual([
    "hold -50 refunded",
    "reversal -30 refunded",
    "release 50 refunded",
    "charge -15 refunded",
    "reversal -35 refunded",
  ]);
  expect(await account.unbalanced()).toEqual([]);
});

const by = { reason: "Support case", operator: "owner" };

test("a correction adds or removes credits once and records who and why", async () => {
  const account = await createAccount();
  await account.grant("pack", 100, { expiresAt: daysLater(1) });
  const correct = (key: string, credits: number, expiresAt?: Date) =>
    account.inTenant((tx) => correctCredits(tx, { key, credits, expiresAt, ...by }, start));
  expect(await correct("add", 50, daysLater(2))).toEqual({ status: "corrected" });
  expect(await correct("remove", -120)).toEqual({ status: "corrected" });
  expect(await correct("add", 50, daysLater(2))).toEqual({ status: "repeated" });
  expect(await correct("remove", -5)).toEqual({ status: "repeated" });
  expect(await correct("too-many", -31)).toEqual({ status: "refused", available: 30, needed: 31 });
  expect(await account.entries()).toEqual([
    "grant 100 pack",
    "correction 50 add",
    "correction -100 pack",
    "correction -20 add",
  ]);
  const audit = await account.inTenant((tx) =>
    tx.execute(
      "SELECT DISTINCT reason, operator, created_at FROM app.credit_entries WHERE correction_key = 'remove'",
    ),
  );
  expect(audit).toEqual([{ ...by, created_at: start }]);
});

test("a correction without a usable amount or expiry is refused before anything changes", async () => {
  const account = await createAccount();
  const correct = (credits: number, expiresAt?: Date) =>
    account.inTenant((tx) => correctCredits(tx, { key: "bad", credits, expiresAt, ...by }, start));
  await expect(correct(0)).rejects.toMatchObject({ fields: ["credits"] });
  await expect(correct(1.5, daysLater(1))).rejects.toMatchObject({ fields: ["credits"] });
  await expect(correct(5)).rejects.toMatchObject({ fields: ["expiresAt"] });
  await expect(correct(5, start)).rejects.toMatchObject({ fields: ["expiresAt"] });
  expect(await account.entries()).toEqual([]);
});

test("the application role cannot rewrite the ledger or overdraw a batch", async () => {
  const account = await createAccount();
  await account.grant("pack", 10);
  for (const [sql, code] of [
    ["UPDATE app.credit_entries SET amount = 99", "42501"],
    ["DELETE FROM app.credit_entries", "42501"],
    ["DELETE FROM app.credit_grants", "42501"],
    ["UPDATE app.credit_grants SET amount = 99", "42501"],
    ["DELETE FROM app.credit_holds", "42501"],
    ["UPDATE app.credit_holds SET amount = 99", "42501"],
    ["UPDATE app.credit_grants SET remaining = -1", "23514"],
  ] as const) {
    await expect(account.inTenant((tx) => tx.execute(sql))).rejects.toMatchObject({ code });
  }
});

test("one account cannot read, grant to or hold credits of another", async () => {
  const [first, second] = [await createAccount(), await createAccount()];
  await first.grant("mine", 100, { paymentId: "pay_1" });
  await hold(first, "running", 40);
  await second.inTenant((tx) => reversePayment(tx, "pay_1", start));
  expect(await second.wallet()).toEqual({ available: 0, held: 0, checking: [], batches: [] });
  await expect(second.work.settle(second.tenantId, "running", { result: "completed" })).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  for (const table of ["billing_accounts", "credit_grants", "credit_holds", "credit_entries"]) {
    const read = `SELECT 1 FROM app.${table} WHERE tenant_id = $1`;
    expect(await second.inTenant((tx) => tx.execute(read, [first.tenantId]))).toEqual([]);
  }
  await expect(
    second.inTenant((tx) =>
      tx.execute("INSERT INTO app.billing_accounts (tenant_id) VALUES ($1)", [first.tenantId]),
    ),
  ).rejects.toMatchObject({ code: "42501" });
  expect(await first.wallet()).toMatchObject({ available: 60, held: 40 });
});

test("credits are spent by earliest expiry, then oldest grant", async () => {
  const batch = fc.record({ credits: fc.integer({ min: 1, max: 40 }), days: fc.integer({ min: 1, max: 3 }) });
  await fc.assert(
    fc.property(fc.array(batch, { minLength: 1, maxLength: 5 }), fc.nat(), async (batches, seed) => {
      const account = await createAccount();
      for (const [index, { credits, days }] of batches.entries()) {
        await account.grant(`b${index}`, credits, { expiresAt: daysLater(days) });
      }
      const total = batches.reduce((sum, { credits }) => sum + credits, 0);
      let left = 1 + (seed % total);
      await hold(account, "action", left);
      const expected: string[] = [];
      const order = [...batches.entries()].toSorted(([a, x], [b, y]) => x.days - y.days || a - b);
      for (const [index, { credits }] of order) {
        const taken = Math.min(credits, left);
        if (taken > 0) expected.push(`hold -${taken} b${index}`);
        left -= taken;
      }
      expect((await account.entries()).slice(batches.length)).toEqual(expected);
    }),
    { numRuns: 25, seed: 20261230 },
  );
}, 60_000);

type Command = { kind: string; credits: number; target: number; hours: number };

async function run(account: CreditAccount, { kind, credits, target, hours }: Command, index: number) {
  const { state, tenantId, work, inTenant } = account;
  const usage = [{ step: "only", costMicros: credits * 7_000 }];
  const later = (added: number) => new Date(state.now.getTime() + added * 3_600_000);
  state.now = later(hours);
  const commands: Record<string, () => Promise<unknown>> = {
    grant: () =>
      account.grant(`g${index}`, credits, { paymentId: `p${target}`, startsAt: state.now, expiresAt: later(24) }),
    hold: () => work.hold(tenantId, { ...action(`a${target}`, credits), approvedCredits: 1_000 }),
    start: () => work.startStep(tenantId, `a${target}`, "only"),
    settle: () => work.settle(tenantId, `a${target}`, { result: "completed", usage }),
    cancel: () => work.settle(tenantId, `a${target}`, { result: "cancelled", usage }),
    unknown: () => work.settle(tenantId, `a${target}`, { result: "failed_unknown_cost" }),
    freeze: () => inTenant((tx) => setPaymentFrozen(tx, `p${target}`, credits % 2 === 0, state.now)),
    reverse: () => inTenant((tx) => reversePayment(tx, `p${target}`, state.now)),
    correct: () => inTenant((tx) => correctCredits(tx, { key: `c${index}`, credits: -credits, ...by }, state.now)),
  };
  try {
    await commands[kind]?.();
  } catch (error) {
    expect(error).toMatchObject({ code: "NOT_FOUND" });
  }
}

test("after any sequence of changes every batch equals the sum of its ledger entries", async () => {
  const command = fc.record({
    kind: fc.oneof(
      { weight: 4, arbitrary: fc.constantFrom("grant", "hold", "start") },
      { weight: 2, arbitrary: fc.constantFrom("settle", "cancel", "unknown") },
      { weight: 1, arbitrary: fc.constantFrom("freeze", "reverse", "correct") },
    ),
    credits: fc.integer({ min: 1, max: 40 }),
    target: fc.nat({ max: 3 }),
    hours: fc.nat({ max: 12 }),
  });
  await fc.assert(
    fc.property(fc.array(command, { minLength: 5, maxLength: 25 }), async (commands) => {
      const account = await createAccount();
      for (const [index, next] of commands.entries()) await run(account, next, index);
      expect(await account.unbalanced()).toEqual([]);
      const [totals] = await account.inTenant((tx) =>
        tx.execute(
          `SELECT (SELECT COALESCE(sum(charge), 0)::int FROM app.credit_holds) AS charged,
            (SELECT COALESCE(-sum(amount), 0)::int FROM app.credit_entries WHERE kind = 'charge') AS posted,
            (SELECT COALESCE(sum(amount) FILTER (WHERE status IN ('open', 'unknown')), 0)::int
              FROM app.credit_holds) AS held,
            (SELECT COALESCE(-sum(amount) FILTER (WHERE kind IN ('hold', 'release')), 0)::int
              FROM app.credit_entries) AS out`,
        ),
      );
      expect(totals).toMatchObject({ posted: totals?.["charged"], out: totals?.["held"] });
    }),
    { numRuns: 40, seed: 20261231 },
  );
}, 120_000);
