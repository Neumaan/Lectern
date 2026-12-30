import { expect, test } from "vitest";
import { creditAccounts } from "../credit-fixture.ts";

const createAccount = creditAccounts();

test("the fixture reports a batch that its ledger entries do not explain", async () => {
  const account = await createAccount();
  await account.grant("pack-1", 100);
  expect(await account.unbalanced()).toEqual([]);
  await account.inTenant((tx) => tx.execute("UPDATE app.credit_grants SET remaining = 40"));
  expect(await account.unbalanced()).toMatchObject([{ source_key: "pack-1", entries: 100 }]);
});
