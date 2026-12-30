import { expect, test } from "vitest";
import { readHistory } from "../../index.ts";
import { creditAccounts, daysLater, start, steps } from "../credit-fixture.ts";

const createAccount = creditAccounts();

test("the wallet lists batches with credits left in spending order", async () => {
  const account = await createAccount();
  await account.grant("pack", 500, { expiresAt: daysLater(365) });
  await account.grant("month", 300, { source: "plan", expiresAt: daysLater(31) });
  await account.work.hold(account.tenantId, { key: "deck", steps, approvedCredits: 50 });
  const common = { startsAt: start, frozen: false };
  expect(await account.wallet()).toEqual({
    available: 750,
    held: 50,
    checking: [],
    batches: [
      { ...common, source: "plan", credits: 300, remaining: 250, expiresAt: daysLater(31) },
      { ...common, source: "pack", credits: 500, remaining: 500, expiresAt: daysLater(365) },
    ],
  });
});

test("history pages run newest first and show the Estimate and final charge of an action", async () => {
  const account = await createAccount();
  await account.grant("pack", 100);
  await account.work.hold(account.tenantId, { key: "deck", steps, approvedCredits: 50 });
  const read = (limit: number, before?: string) => account.inTenant((tx) => readHistory(tx, { limit, before }));
  expect((await read(1)).entries).toMatchObject([{ kind: "hold", action: { key: "deck", estimate: 40 } }]);
  await account.work.settle(account.tenantId, "deck", { result: "completed" });

  const first = await read(3);
  const batch = { source: "pack", expiresAt: daysLater(30) };
  const entry = {
    at: start,
    reason: undefined,
    batch,
    action: { key: "deck", estimate: 40, charge: 40 },
  };
  expect(first.entries).toMatchObject([
    { ...entry, kind: "charge", amount: -40 },
    { ...entry, kind: "release", amount: 50 },
    { ...entry, kind: "hold", amount: -50 },
  ]);
  const second = await read(3, first.next);
  expect(second.next).toBeUndefined();
  expect(second.entries).toMatchObject([{ kind: "grant", amount: 100, action: undefined }]);
  expect((await read(4)).next).toBeUndefined();
});
