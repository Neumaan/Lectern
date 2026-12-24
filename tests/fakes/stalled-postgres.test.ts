import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { setTimeout } from "node:timers/promises";
import { expect, test } from "vitest";
import { createStalledPostgres } from "./stalled-postgres.ts";

test("bounds an unanswered query after PostgreSQL startup completes", async () => {
  const server = await createStalledPostgres("query");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: server.url,
    statementTimeoutMs: 200,
  });
  const timer = new AbortController();
  try {
    const outcome = await Promise.race([
      database.checkReadiness(),
      setTimeout(4_000, "query did not time out", { signal: timer.signal }),
    ]);
    expect(outcome).toEqual({ status: "unavailable", reason: "CONNECTION_FAILED" });
    expect(server.queryCount()).toBe(1);
  } finally {
    timer.abort();
    await server.close();
    await database.close();
  }
});
