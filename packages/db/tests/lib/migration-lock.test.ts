import { expect, onTestFinished, test } from "vitest";
import { createPgliteMigrationExecutor } from "../../../../tests/fakes/pglite-pool.ts";
import {
  MigrationLockTimeoutFailure,
  runMigrations,
  type MigrationClock,
  type MigrationExecutor,
} from "../../index.ts";

const lock = { key: 8_421_513, timeoutMs: 1_000, retryMs: 250 };
const probe = { name: "0001_lock_probe.sql", sql: "SELECT 1;", checksum: "sha-probe", concurrently: false };

// Time moves only when the runner sleeps or a lock query takes `latencyMs`.
function fakeClock() {
  const state = { at: 0, sleeps: [] as number[] };
  const clock: MigrationClock = {
    now: () => state.at,
    sleep: (ms) => {
      state.sleeps.push(ms);
      state.at += ms;
      return Promise.resolve();
    },
  };
  return { state, clock };
}

// Answers `pg_try_advisory_lock` with false until attempt `freesAt`; everything else runs on PGlite.
function contendedExecutor(options: { freesAt?: number; latencyMs?: number; advance: (ms: number) => void }) {
  const { executor: pglite, logged } = createPgliteMigrationExecutor();
  onTestFinished(() => pglite.close());
  const seen = { attempts: 0, unlocks: 0, statements: [] as string[] };
  const executor: MigrationExecutor = {
    ...pglite,
    query(sql, values) {
      if (!sql.includes("pg_try_advisory_lock")) return pglite.query(sql, values);
      seen.attempts += 1;
      options.advance(options.latencyMs ?? 0);
      return pglite.query(`SELECT ${seen.attempts === options.freesAt} AS locked`);
    },
    inTransaction(sql, values, followUp) {
      if (sql.includes("pg_advisory_unlock")) {
        seen.unlocks += 1;
        return Promise.resolve();
      }
      seen.statements.push(sql);
      return pglite.inTransaction(sql, values, followUp);
    },
  };
  return { executor, seen, logged };
}

test("a runner retries every retryMs and applies nothing once the lock budget is spent", async () => {
  const { state, clock } = fakeClock();
  const { executor, seen } = contendedExecutor({ advance: (ms) => (state.at += ms) });

  const failure = await runMigrations(executor, [probe], lock, clock).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(MigrationLockTimeoutFailure);
  expect(failure).toMatchObject({ code: "MIGRATION_LOCK_TIMEOUT", timeoutMs: 1_000 });
  // Tries at 0, 250, 500, 750 and 1000 ms, then stops: another sleep would pass the budget.
  expect(seen.attempts).toBe(5);
  expect(state.sleeps).toEqual([250, 250, 250, 250]);
  expect(seen.statements).toEqual([]);
  expect(seen.unlocks).toBe(0);
}, 30_000);

test("a runner applies its migrations once the lock frees at attempt k", async () => {
  const { state, clock } = fakeClock();
  const { executor, seen } = contendedExecutor({ freesAt: 3, advance: (ms) => (state.at += ms) });

  expect(await runMigrations(executor, [probe], lock, clock)).toEqual({
    applied: ["0001_lock_probe.sql"],
    skipped: [],
    concurrent: [],
  });
  expect(seen.attempts).toBe(3);
  expect(state.sleeps).toEqual([250, 250]);
  expect(seen.unlocks).toBe(1);
}, 30_000);

test("slow lock queries cannot stretch the wait past timeoutMs", async () => {
  const { state, clock } = fakeClock();
  const { executor, seen } = contendedExecutor({ latencyMs: 100, advance: (ms) => (state.at += ms) });

  await expect(runMigrations(executor, [probe], { ...lock, retryMs: 300 }, clock)).rejects.toBeInstanceOf(
    MigrationLockTimeoutFailure,
  );
  // Each try costs 100 ms, so tries end at 100, 500 and 900 ms; a fourth would end past 1000 ms.
  expect(seen.attempts).toBe(3);
  expect(state.sleeps).toEqual([300, 300]);
  expect(state.at).toBe(900);
}, 30_000);

test("a failed lock release is logged through the executor's logger and the run still succeeds", async () => {
  const { clock } = fakeClock();
  const { executor: pglite, logged } = createPgliteMigrationExecutor();
  onTestFinished(() => pglite.close());
  const executor: MigrationExecutor = {
    ...pglite,
    inTransaction: (sql, values, followUp) =>
      sql.includes("pg_advisory_unlock")
        ? Promise.reject(new Error("connection reset"))
        : pglite.inTransaction(sql, values, followUp),
  };

  expect((await runMigrations(executor, [probe], lock, clock)).applied).toEqual(["0001_lock_probe.sql"]);
  expect(logged).toEqual(["Migration lock release failed"]);
}, 30_000);
