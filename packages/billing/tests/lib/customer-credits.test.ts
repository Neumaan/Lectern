import type { TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import { createCustomer } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { creditAccounts, daysLater, hoursLater, rules, start, steps } from "../credit-fixture.ts";

const addAccount = provisionedAccounts();
const createAccount = creditAccounts();
const catalog = () =>
  Promise.resolve({
    version: 1,
    newSalesAllowed: true,
    graceDays: 7,
    keptActions: ["view", "delete"] as const,
    plans: [],
  });

async function setupAccounts() {
  const first = await createAccount();
  const second = await createAccount();
  const emptyAccount = await addAccount(start);
  const database = {
    withTenant<T>(id: TenantId, fn: Parameters<typeof first.inTenant<T>>[0]): Promise<T> {
      if (id === first.tenantId) return first.inTenant(fn);
      if (id === second.tenantId) return second.inTenant(fn);
      if (id === emptyAccount.tenantId) return emptyAccount.database.withTenant(id, fn);
      throw new Error(`Unexpected tenant ${id}`);
    },
  };
  await first.grant("month", 300, { source: "plan", expiresAt: daysLater(31) });
  await first.grant("pack", 500, { source: "pack", expiresAt: daysLater(365) });
  await second.grant("other-pack", 900, { source: "pack", expiresAt: daysLater(100) });
  const customer = createCustomer({ database, now: () => start, catalog, selling: undefined });
  return { first, second, emptyAccount, customer };
}

test("customer.credits returns balance, batches, and open AI hold Estimate", async () => {
  const { first, customer } = await setupAccounts();
  await first.work.hold(first.tenantId, { key: "deck-1", steps, approvedCredits: 50 });
  const page = await customer.credits(first.tenantId, { limit: 2 });
  expect([page.available, page.held, page.checking]).toEqual([750, 50, []]);
  expect(page.batches.map((b) => [b.source, b.remaining, b.credits, b.frozen])).toEqual([
    ["plan", 250, 300, false],
    ["pack", 500, 500, false],
  ]);
  expect(page.history.entries[0]).toMatchObject({
    kind: "hold",
    amount: -50,
    action: { key: "deck-1", estimate: 40 },
  });
  expect(page.history.next).toBeTypeOf("string");
});

test("customer.credits pages settled history and isolates tenants", async () => {
  const { first, second, emptyAccount, customer } = await setupAccounts();
  await first.work.hold(first.tenantId, { key: "deck-1", steps, approvedCredits: 50 });
  await first.work.settle(first.tenantId, "deck-1", { result: "completed" });

  const settled = await customer.credits(first.tenantId, { limit: 3 });
  expect([settled.available, settled.held]).toEqual([760, 0]);
  expect(settled.history.entries.map((entry) => entry.kind)).toEqual(["charge", "release", "hold"]);
  expect(settled.history.entries[0]).toMatchObject({ action: { key: "deck-1", estimate: 40, charge: 40 } });

  const nextPage = await customer.credits(first.tenantId, { limit: 3, before: settled.history.next });
  expect([nextPage.history.next, nextPage.history.entries.map((e) => e.kind)]).toEqual([
    undefined,
    ["grant", "grant"],
  ]);

  const other = await customer.credits(second.tenantId, { limit: 10 });
  expect([other.available, other.held, other.batches.length, other.history.entries.length]).toEqual([
    900, 0, 1, 1,
  ]);
  expect(await customer.credits(emptyAccount.tenantId)).toEqual({
    available: 0,
    held: 0,
    checking: [],
    batches: [],
    history: { entries: [] },
  });
});

test("customer.credits exposes unknown-cost reservations and their ISO release deadline", async () => {
  const { first, customer } = await setupAccounts();
  await first.work.hold(first.tenantId, { key: "deck-unknown", steps, approvedCredits: 50 });
  await first.work.startStep(first.tenantId, "deck-unknown", "research");
  await first.work.settle(first.tenantId, "deck-unknown", { result: "failed_unknown_cost" });

  const page = await customer.credits(first.tenantId, { limit: 5 });
  expect([page.available, page.held, page.checking]).toEqual([
    750,
    50,
    [{ credits: 50, until: hoursLater(rules.unknownCostHoldHours).toISOString() }],
  ]);
});
