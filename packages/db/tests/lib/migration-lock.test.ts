import type { QueryResultRow } from "pg";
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

// The clock starts well past zero, so a deadline that ignores the start time fails these tests.
const start = 10_000;

// Time moves only when the runner sleeps or a lock query takes `latencyMs`.
function fakeClock() {
  const state = { at: start, sleeps: [] as number[], sleptAt: [] as number[] };
  const clock: MigrationClock = {
    now: () => state.at,
    sleep: (ms) => {
      state.sleeps.push(ms);
      state.sleptAt.push(state.at);
      state.at += ms;
      return Promise.resolve();
    },
  };
  return { state, clock };
}

// Answers `pg_try_advisory_lock` with false until attempt `freesAt`; everything else runs on PGlite.
function contendedExecutor(options: {
  freesAt?: number;
  latencyMs?: number;
  now: () => number;
  advance: (ms: number) => void;
}) {
  const { executor: pglite, logged } = createPgliteMigrationExecutor();
  onTestFinished(() => pglite.close());
  const seen = { attempts: 0, triedAt: [] as number[], unlocks: 0, statements: [] as string[] };
  const executor: MigrationExecutor = {
    ...pglite,
    query(sql, values) {
      if (!sql.includes("pg_try_advisory_lock")) return pglite.query(sql, values);
      seen.attempts += 1;
      seen.triedAt.push(options.now());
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
  const { executor, seen } = contendedExecutor({ now: () => state.at, advance: (ms) => (state.at += ms) });

  const failure = await runMigrations(executor, [probe], lock, clock).catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(MigrationLockTimeoutFailure);
  expect(failure).toMatchObject({ code: "MIGRATION_LOCK_TIMEOUT", timeoutMs: 1_000 });
  // Tries at 0, 250, 500, 750 and 1000 ms after the start, then stops: another sleep would pass the budget.
  expect(seen.attempts).toBe(5);
  expect(seen.triedAt).toEqual([start, start + 250, start + 500, start + 750, start + 1_000]);
  expect(state.sleeps).toEqual([250, 250, 250, 250]);
  expect(state.sleptAt).toEqual([start, start + 250, start + 500, start + 750]);
  expect(state.at).toBe(start + 1_000);
  expect(seen.statements).toEqual([]);
  expect(seen.unlocks).toBe(0);
}, 30_000);

test("a runner applies its migrations once the lock frees at attempt k", async () => {
  const { state, clock } = fakeClock();
  const { executor, seen } = contendedExecutor({
    freesAt: 3,
    now: () => state.at,
    advance: (ms) => (state.at += ms),
  });

  expect(await runMigrations(executor, [probe], lock, clock)).toEqual({
    applied: ["0001_lock_probe.sql"],
    skipped: [],
    concurrent: [],
  });
  expect(seen.attempts).toBe(3);
  expect(seen.triedAt).toEqual([start, start + 250, start + 500]);
  expect(state.sleeps).toEqual([250, 250]);
  expect(state.sleptAt).toEqual([start, start + 250]);
  expect(seen.unlocks).toBe(1);
}, 30_000);

test("slow lock queries cannot stretch the wait past timeoutMs", async () => {
  const { state, clock } = fakeClock();
  const { executor, seen } = contendedExecutor({
    latencyMs: 100,
    now: () => state.at,
    advance: (ms) => (state.at += ms),
  });

  await expect(runMigrations(executor, [probe], { ...lock, retryMs: 300 }, clock)).rejects.toBeInstanceOf(
    MigrationLockTimeoutFailure,
  );
  // Each try costs 100 ms, so tries start at 0, 400 and 800 ms after the start; a fourth would end past 1000 ms.
  expect(seen.attempts).toBe(3);
  expect(seen.triedAt).toEqual([start, start + 400, start + 800]);
  expect(state.sleeps).toEqual([300, 300]);
  expect(state.sleptAt).toEqual([start + 100, start + 500]);
  expect(state.at).toBe(start + 900);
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

test("without an injected clock the runner really waits retryMs between tries", async () => {
  const { executor: pglite } = createPgliteMigrationExecutor();
  onTestFinished(() => pglite.close());
  // Warm PGlite first, so the measured gap holds only the runner's sleep.
  await pglite.query("SELECT 1");
  const answeredAt: number[] = [];
  const askedAt: number[] = [];
  const executor: MigrationExecutor = {
    ...pglite,
    async query<T extends QueryResultRow>(sql: string, values?: readonly unknown[]) {
      if (!sql.includes("pg_try_advisory_lock")) return pglite.query<T>(sql, values);
      askedAt.push(performance.now());
      const rows = await pglite.query<T>(`SELECT ${askedAt.length === 2} AS locked`);
      answeredAt.push(performance.now());
      return rows;
    },
    inTransaction: (sql, values, followUp) =>
      sql.includes("pg_advisory_unlock") ? Promise.resolve() : pglite.inTransaction(sql, values, followUp),
  };

  await runMigrations(executor, [probe], { ...lock, retryMs: 20 });
  const [, secondAsk] = askedAt;
  const [firstAnswer] = answeredAt;
  expect(askedAt).toHaveLength(2);
  // Timers fire on a millisecond loop clock, so allow 1 ms against performance.now().
  expect((secondAsk ?? 0) - (firstAnswer ?? 0)).toBeGreaterThanOrEqual(19);
}, 30_000);
