import { PGlite } from "@electric-sql/pglite";
import type { DatabaseClient, DatabasePool, MigrationExecutor } from "@acme/db";
import { vi } from "vitest";

// Starting PGlite takes about 3 seconds, too close to the default limit of 5 on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

export type PglitePoolHarness = {
  pool: DatabasePool;
  query<T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<readonly T[]>;
  close(): Promise<void>;
};

function isMultiStatement(sql: string, values: readonly unknown[] | undefined): boolean {
  if (values !== undefined) return false;
  const trimmed = sql.trim().replace(/;$/u, "");
  return trimmed.includes(";");
}

function createMutex() {
  let locked = false;
  const waiters: (() => void)[] = [];
  return {
    acquire(): Promise<void> {
      if (!locked) {
        locked = true;
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        waiters.push(resolve);
      });
    },
    release(): void {
      const next = waiters.shift();
      if (next) next();
      else locked = false;
    },
  };
}

async function withMutex<T>(mutex: ReturnType<typeof createMutex>, work: () => Promise<T>) {
  await mutex.acquire();
  try {
    return await work();
  } finally {
    mutex.release();
  }
}

export function createPglitePoolHarness(): PglitePoolHarness {
  const db = new PGlite();
  const mutex = createMutex();
  async function run<T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]) {
    if (isMultiStatement(sql, values)) {
      await db.exec(sql);
      return { rows: [] as readonly T[] };
    }
    const result = values === undefined ? await db.query<T>(sql) : await db.query<T>(sql, [...values]);
    return { rows: result.rows };
  }
  const pool: DatabasePool = {
    async connect(): Promise<DatabaseClient> {
      await mutex.acquire();
      return { query: run, release: () => mutex.release() };
    },
    query: <T extends Record<string, unknown>>(sql: string) => withMutex(mutex, () => run<T>(sql)),
    end: () => db.close(),
  };
  return {
    pool,
    query: async <T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]) =>
      (await withMutex(mutex, () => run<T>(sql, values))).rows,
    close: () => db.close(),
  };
}

export function createPgliteMigrationExecutor(): {
  db: PGlite;
  executor: MigrationExecutor;
  logged: readonly string[];
} {
  const db = new PGlite();
  const logged: string[] = [];
  const executor: MigrationExecutor = {
    logger: { error: (message) => void logged.push(message) },
    async inTransaction(sql, values, followUp) {
      await db.exec("BEGIN");
      try {
        if (values === undefined) await db.exec(sql);
        else await db.query(sql, [...values]);
        if (followUp !== undefined) await db.query(followUp.sql, [...followUp.values]);
        await db.exec("COMMIT");
      } catch (error) {
        await db.exec("ROLLBACK");
        throw error;
      }
    },
    async outsideTransaction(sql) {
      await db.exec(sql);
    },
    async query<T extends Record<string, unknown>>(
      sql: string,
      values?: readonly unknown[],
    ): Promise<readonly T[]> {
      return (await (values === undefined ? db.query<T>(sql) : db.query<T>(sql, [...values]))).rows;
    },
    close: () => db.close(),
  };
  return { db, executor, logged };
}
