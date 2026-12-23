import { expect, test } from "vitest";
import { createPgliteMigrationExecutor, createPglitePoolHarness } from "./pglite-pool.ts";

test("serializes pool checkouts and keeps semicolons inside parameterized values", async () => {
  const harness = createPglitePoolHarness();
  try {
    await harness.query("CREATE TABLE items (value text NOT NULL)");
    const rows = await harness.query<{ value: string }>("INSERT INTO items (value) VALUES ($1) RETURNING value", [
      "a; b; c",
    ]);
    expect(rows).toEqual([{ value: "a; b; c" }]);

    const first = await harness.pool.connect();
    let secondAcquired = false;
    const pendingSecond = (async () => {
      const client = await harness.pool.connect();
      secondAcquired = true;
      return client;
    })();
    await Promise.resolve();
    expect(secondAcquired).toBe(false);
    first.release();
    const second = await pendingSecond;
    expect(secondAcquired).toBe(true);
    second.release();
  } finally {
    await harness.close();
  }
}, 30_000);

test("runs migration executor transactions and rolls back on failure", async () => {
  const { executor } = createPgliteMigrationExecutor();
  try {
    await executor.inTransaction("CREATE TABLE tx_test (id int PRIMARY KEY)");
    await expect(
      executor.inTransaction("INSERT INTO tx_test VALUES (1); INSERT INTO tx_test VALUES (1);"),
    ).rejects.toThrow();
    expect(await executor.query("SELECT id FROM tx_test")).toEqual([]);
  } finally {
    await executor.close();
  }
}, 30_000);
