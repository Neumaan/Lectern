import { expect, test } from "vitest";
import { creditAccounts, hoursLater, rules, steps } from "../credit-fixture.ts";

const createAccount = creditAccounts();

async function heldAccount() {
  const account = await createAccount();
  const { tenantId, work, state } = account;
  await account.grant("pack", 100);
  await work.hold(tenantId, { key: "deck", steps, approvedCredits: 50 });
  return {
    ...account,
    at(hours: number) {
      state.now = hoursLater(hours);
    },
    start: (step: string) => work.startStep(tenantId, "deck", step),
    settle: (outcome: Parameters<typeof work.settle>[2]) => work.settle(tenantId, "deck", outcome),
    readHold: async () => {
      const [row] = await account.inTenant((tx) =>
        tx.execute("SELECT status, deadline, charge, closed_at, steps FROM app.credit_holds"),
      );
      return row;
    },
  };
}

const released = ["grant 100 pack", "hold -50 pack", "release 50 pack"];

test("failed with unknown cost holds the credits until the deadline, then releases them all", async () => {
  const account = await heldAccount();
  await account.start("research");
  account.at(5);
  const unknown = await account.settle({ result: "failed_unknown_cost" });
  expect(unknown).toMatchObject({ status: "unknown", deadline: hoursLater(29) });
  account.at(6);
  expect(await account.settle({ result: "failed_unknown_cost" })).toEqual(unknown);
  expect(await account.start("write")).toBe(false);

  account.state.now = new Date(hoursLater(29).getTime() - 1);
  const checking = [{ credits: 50, until: hoursLater(29) }];
  expect(await account.wallet()).toMatchObject({ available: 50, held: 50, checking });
  account.at(29);
  expect(await account.wallet()).toMatchObject({ available: 100, held: 0, checking: [] });
  expect(await account.entries()).toEqual(released);
  expect(await account.readHold()).toMatchObject({ status: "released", charge: 0, closed_at: hoursLater(29) });
});

test("an action that never reports is released after its last started step, or after the hold", async () => {
  const silent = await heldAccount();
  silent.at(23);
  expect(await silent.wallet()).toMatchObject({ available: 50, held: 50, checking: [] });
  silent.at(24);
  expect(await silent.wallet()).toMatchObject({ available: 100, held: 0 });

  const crashed = await heldAccount();
  crashed.at(2);
  await crashed.start("research");
  crashed.at(10);
  await crashed.start("write");
  crashed.at(12);
  expect(await crashed.start("research")).toBe(true);
  expect(await crashed.readHold()).toMatchObject({
    deadline: hoursLater(34),
    steps: [{ startedAt: hoursLater(2).toISOString() }, { startedAt: hoursLater(10).toISOString() }],
  });
  crashed.at(33);
  expect((await crashed.wallet()).held).toBe(50);
  crashed.at(34);
  await crashed.work.releaseOverdue(crashed.tenantId);
  expect(await crashed.entries()).toEqual(released);
});

test("usage before the deadline settles an unknown hold normally", async () => {
  const account = await heldAccount();
  await account.start("research");
  await account.settle({ result: "failed_unknown_cost" });
  account.at(23);
  const usage = [{ step: "research", costMicros: 72_000 }];
  expect(await account.settle({ result: "failed_unknown_cost", usage })).toMatchObject({
    status: "settled",
    charge: 8,
  });
  expect(await account.wallet()).toMatchObject({ available: 92, held: 0, checking: [] });
});

test("usage after the deadline changes no charge, only Lectern's cost record", async () => {
  const account = await heldAccount();
  await account.start("research");
  await account.settle({ result: "failed_unknown_cost" });
  account.at(24);
  const usage = [{ step: "research", costMicros: 72_000 }];
  expect(await account.settle({ result: "failed_with_cost", usage })).toMatchObject({
    status: "released",
    charge: 0,
  });
  expect(await account.entries()).toEqual(released);
  expect(await account.readHold()).toMatchObject({ steps: [{ reportedCostMicros: 72_000 }, { key: "write" }] });
  expect(await account.start("write")).toBe(false);
});

test("the deadline length is the one approved with the hold", async () => {
  const account = await heldAccount();
  account.state.rules = { ...rules, unknownCostHoldHours: 1 };
  await account.start("research");
  expect(await account.readHold()).toMatchObject({ deadline: hoursLater(24) });
});

test("a hold refuses steps and usage it does not know, and actions without a hold", async () => {
  const account = await heldAccount();
  await expect(account.start("draw")).rejects.toMatchObject({ fields: ["step"] });
  const usage = [{ step: "draw", costMicros: 1 }];
  await expect(account.settle({ result: "completed", usage })).rejects.toMatchObject({ fields: ["usage"] });
  await expect(account.work.startStep(account.tenantId, "other", "research")).rejects.toMatchObject({
    code: "NOT_FOUND",
  });
  expect(await account.wallet()).toMatchObject({ available: 50, held: 50 });
});
