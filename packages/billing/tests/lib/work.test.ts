import { expect, test } from "vitest";
import { createWork, grantCredits, reversePayment, setPaymentFrozen, type Outcome } from "../../index.ts";
import { creditAccounts, daysLater, rules, start, steps, type CreditAccount } from "../credit-fixture.ts";

const createAccount = creditAccounts();

const deck = { key: "deck", steps, approvedCredits: 50 };
const hold = (account: CreditAccount, action = deck) => account.work.hold(account.tenantId, action);
const settle = (account: CreditAccount, outcome: Outcome) =>
  account.work.settle(account.tenantId, "deck", outcome);
const completed = (research: number, write: number): Outcome => ({
  result: "completed",
  usage: [
    { step: "research", costMicros: research },
    { step: "write", costMicros: write },
  ],
});

async function startBoth(account: CreditAccount) {
  for (const { key } of steps) await account.work.startStep(account.tenantId, "deck", key);
}

test("a hold spans batches, soonest expiry first, and records its terms", async () => {
  const account = await createAccount();
  await account.grant("pack", 100, { expiresAt: daysLater(365) });
  await account.grant("month", 30, { source: "plan", expiresAt: daysLater(20) });
  expect(await hold(account)).toEqual({
    status: "held",
    hold: {
      actionKey: "deck",
      status: "open",
      estimate: 40,
      amount: 50,
      charge: undefined,
      deadline: daysLater(1),
    },
  });
  expect((await account.entries()).slice(2)).toEqual(["hold -30 month", "hold -20 pack"]);
  const terms = await account.inTenant((tx) =>
    tx.execute(`SELECT settings_version::int, provider_cost_micros_per_credit::int, minimum_charge_credits,
      estimate_margin_percent, unknown_cost_hold_hours, steps FROM app.credit_holds`),
  );
  expect(terms).toEqual([
    {
      settings_version: 3,
      provider_cost_micros_per_credit: 10_000,
      minimum_charge_credits: 1,
      estimate_margin_percent: 25,
      unknown_cost_hold_hours: 24,
      steps,
    },
  ]);
});

test("a charge takes the soonest-expiring held credits and returns the later ones", async () => {
  const account = await createAccount();
  await account.grant("pack", 100, { expiresAt: daysLater(365) });
  await account.grant("month", 30, { source: "plan", expiresAt: daysLater(20) });
  await hold(account);
  await settle(account, { result: "completed" });
  expect((await account.entries()).slice(4)).toEqual([
    "release 30 month",
    "charge -30 month",
    "release 20 pack",
    "charge -10 pack",
  ]);
});

test("too few credits, no paid access and a higher price than approved are refused without a trace", async () => {
  const account = await createAccount();
  await account.grant("pack", 49);
  const refused = { status: "refused", available: 49, needed: 50 };
  expect(await hold(account)).toEqual({ ...refused, reason: "insufficient_credits" });
  expect(await hold(account, { ...deck, approvedCredits: 49 })).toEqual({
    ...refused,
    reason: "approval_exceeded",
  });
  account.state.paidAccess = false;
  expect(await hold(account)).toEqual({ ...refused, reason: "paid_access_required" });
  expect(await account.entries()).toEqual(["grant 49 pack"]);

  account.state.paidAccess = true;
  await account.grant("one-more", 1);
  expect(await hold(account)).toMatchObject({ status: "held" });
  expect((await account.wallet()).available).toBe(0);
});

test("credits granted by the paid access check count for the same hold", async () => {
  const { tenantId, inTenant, wallet } = await createAccount();
  const work = createWork({
    database: { withTenant: (_, run) => inTenant(run) },
    logger: { warn: () => undefined },
    now: () => start,
    rules: () => Promise.resolve(rules),
    paidAccess: (tx, now) =>
      grantCredits(
        tx,
        { source: "plan", key: "sub:1", credits: 60, startsAt: now, expiresAt: daysLater(31) },
        now,
      ),
  });
  expect(await work.hold(tenantId, deck)).toMatchObject({ status: "held" });
  expect(await wallet()).toMatchObject({ available: 10, held: 50 });
});

test("repeating an action key returns the first hold, together or after settling", async () => {
  const account = await createAccount();
  await account.grant("pack", 100);
  const [first, second] = await Promise.all([hold(account), hold(account)]);
  expect(second).toEqual(first);
  await settle(account, { result: "completed" });
  account.state.paidAccess = false;
  expect(await hold(account, { ...deck, approvedCredits: 1 })).toMatchObject({
    status: "held",
    hold: { status: "settled", charge: 40 },
  });
  expect(await account.entries()).toHaveLength(4);
});

test("a charge never exceeds the hold, and the excess is stored and logged once", async () => {
  const account = await createAccount();
  await account.grant("pack", 100);
  await hold(account);
  await startBoth(account);
  expect(await settle(account, completed(300_000, 300_001))).toMatchObject({ charge: 50 });
  await settle(account, completed(300_000, 300_001));
  expect((await account.wallet()).available).toBe(50);
  expect(await account.inTenant((tx) => tx.execute("SELECT excess::int FROM app.credit_holds"))).toEqual([
    { excess: 11 },
  ]);
  expect(account.logs).toHaveLength(1);
  expect(account.logs[0]).toMatchObject({ tenantId: account.tenantId, actionKey: "deck", excessCredits: 11 });
});

test("a settings change after the hold does not alter the charge", async () => {
  const account = await createAccount();
  await account.grant("pack", 100);
  await hold(account);
  await startBoth(account);
  account.state.rules = { ...rules, version: 4, providerCostMicrosPerCredit: 1_000, minimumChargeCredits: 45 };
  expect(await settle(account, completed(95_000, 240_500))).toMatchObject({ charge: 34 });
});

test("settling twice returns the first result, and later usage updates cost records only", async () => {
  const account = await createAccount();
  await account.grant("pack", 100);
  await hold(account);
  await startBoth(account);
  const racing = await Promise.all([
    settle(account, { result: "completed" }),
    settle(account, { result: "cancelled" }),
  ]);
  expect(racing[1]).toEqual(racing[0]);
  expect(await settle(account, completed(1, 2))).toEqual(racing[0]);
  expect(await account.entries()).toEqual([
    "grant 100 pack",
    "hold -50 pack",
    "release 50 pack",
    "charge -40 pack",
  ]);
  const [stored] = await account.inTenant((tx) => tx.execute("SELECT steps FROM app.credit_holds"));
  expect(stored).toMatchObject({ steps: [{ reportedCostMicros: 1 }, { reportedCostMicros: 2 }] });
});

test("held credits stay usable past their expiry, and the returned part expires at once", async () => {
  const account = await createAccount();
  await account.grant("month", 60, { source: "plan", expiresAt: daysLater(0.5) });
  await hold(account);
  await startBoth(account);
  account.state.now = daysLater(0.5);
  account.state.paidAccess = false;
  expect(await settle(account, { result: "completed" })).toMatchObject({ charge: 40 });
  expect((await account.entries()).slice(2)).toEqual([
    "expiry -10 month",
    "release 50 month",
    "charge -40 month",
    "expiry -10 month",
  ]);
  expect(await account.wallet()).toEqual({ available: 0, held: 0, checking: [], batches: [] });
});

test("credits returned to a frozen batch stay frozen, and to a reversed batch are removed", async () => {
  const account = await createAccount();
  await account.grant("frozen", 20, { paymentId: "pay_1", expiresAt: daysLater(5) });
  await account.grant("reversed", 30, { paymentId: "pay_2", expiresAt: daysLater(6) });
  await hold(account);
  await account.inTenant((tx) => setPaymentFrozen(tx, "pay_1", true, start));
  await account.inTenant((tx) => reversePayment(tx, "pay_2", start));
  await account.work.startStep(account.tenantId, "deck", "research");
  await settle(account, { result: "cancelled" });
  expect((await account.entries()).slice(4)).toEqual([
    "release 20 frozen",
    "charge -10 frozen",
    "release 30 reversed",
    "reversal -30 reversed",
  ]);
  expect(await account.wallet()).toMatchObject({ available: 0, batches: [{ remaining: 10, frozen: true }] });
  expect(await account.unbalanced()).toEqual([]);
});
