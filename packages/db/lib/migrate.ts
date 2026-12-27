import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Profile } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import type { QueryResultRow } from "pg";
import { MigrationFailure, MigrationLockTimeoutFailure } from "./errors.ts";

export type Migration = {
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
  readonly concurrently: boolean;
};

export type MigrationFollowUp = {
  readonly sql: string;
  readonly values: readonly unknown[];
};

/** The part of `@acme/logger` a migration run needs. Messages carry no SQL, URL or credential. */
type MigrationLogger = { error(message: string): void };

export type MigrationExecutor = {
  readonly logger: MigrationLogger;
  inTransaction(sql: string, values?: readonly unknown[], followUp?: MigrationFollowUp): Promise<void>;
  outsideTransaction(sql: string): Promise<void>;
  query<T extends QueryResultRow>(sql: string, values?: readonly unknown[]): Promise<readonly T[]>;
  close(): Promise<void>;
};

/** The database-wide advisory lock that serializes migration runners, from validated settings. */
export type MigrationLock = {
  readonly key: number;
  readonly timeoutMs: number;
  readonly retryMs: number;
};

/** The time source of the lock wait. Runs use the monotonic system clock; tests inject their own. */
export type MigrationClock = {
  now(): number;
  sleep(ms: number): Promise<void>;
};

const systemClock: MigrationClock = { now: () => performance.now(), sleep: (ms) => delay(ms) };

export type MigrationResult = {
  readonly applied: readonly string[];
  readonly skipped: readonly string[];
  readonly concurrent: readonly string[];
};

const migrationNamePattern = /^\d{4}_[a-z0-9_]+(?:\.concurrent)?\.sql$/u;
const recordMigrationSql =
  "INSERT INTO app.schema_migrations (name, checksum) VALUES ($1, $2) ON CONFLICT DO NOTHING;";
const productionMigrationsDir = fileURLToPath(new URL("../migrations", import.meta.url));
const fixtureMigrationsDir = fileURLToPath(new URL("../tests/fixtures/migrations", import.meta.url));

const bootstrapLedgerSql = `
  CREATE SCHEMA IF NOT EXISTS app;
  CREATE TABLE IF NOT EXISTS app.schema_migrations (
    name text PRIMARY KEY,
    checksum text NOT NULL,
    applied_at timestamptz NOT NULL DEFAULT now()
  );
  REVOKE ALL ON TABLE app.schema_migrations FROM PUBLIC;
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'slides_app') THEN
      REVOKE ALL ON TABLE app.schema_migrations FROM slides_app;
    END IF;
  END $$;
`;

function nextSqlDelimiter(sql: string, start: number): { inSingle: boolean; inDollar: boolean; end: number } {
  const state = { inSingle: false, inDollar: false, end: sql.length };
  for (let i = start; i < sql.length; i += 1) {
    const ch = sql[i];
    if (!state.inSingle && sql.startsWith("$$", i)) {
      state.inDollar = !state.inDollar;
      i += 1;
      continue;
    }
    if (!state.inDollar && ch === "'") state.inSingle = !state.inSingle;
    else if (!state.inSingle && !state.inDollar && ch === ";") return { ...state, end: i };
  }
  return state;
}

export function splitSqlStatements(sql: string): readonly string[] {
  const statements: string[] = [];
  let cursor = 0;
  while (cursor < sql.length) {
    const { end } = nextSqlDelimiter(sql, cursor);
    const statement = sql.slice(cursor, end).trim();
    if (statement.length > 0 && !/^(?:--[^\n]*\s*)+$/u.test(statement)) statements.push(statement);
    cursor = end + 1;
  }
  return statements;
}

function unwrapOuterTransaction(sql: string): string {
  const statements = splitSqlStatements(sql);
  const last = statements[statements.length - 1];
  if (last === undefined || !/^COMMIT$/iu.test(last)) return sql.trim();
  const beginIndex = statements.findIndex((stmt) => /^BEGIN$/iu.test(stmt));
  const allPreamble =
    beginIndex >= 0 &&
    statements.slice(0, beginIndex).every((stmt) => /^(?:(?:--[^\n]*\n\s*)*SET\b)/iu.test(stmt));
  if (!allPreamble) return sql.trim();
  return [...statements.slice(0, beginIndex), ...statements.slice(beginIndex + 1, -1)]
    .map((stmt) => `${stmt};`)
    .join("\n");
}

export async function loadMigrations(directories: readonly string[]): Promise<readonly Migration[]> {
  const names = new Set<string>();
  const migrations: Migration[] = [];
  for (const directory of directories) {
    const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
    for (const file of files) {
      if (!migrationNamePattern.test(file) || names.has(file)) {
        throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["migration"] });
      }
      names.add(file);
      const sql = await readFile(join(directory, file), "utf8");
      migrations.push({
        name: file,
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
        concurrently: file.endsWith(".concurrent.sql"),
      });
    }
  }
  return migrations.sort((left, right) => left.name.localeCompare(right.name));
}

export function loadWorkspaceMigrations(profile: Profile): Promise<readonly Migration[]> {
  const dirs = profile === "local" ? [productionMigrationsDir, fixtureMigrationsDir] : [productionMigrationsDir];
  return loadMigrations(dirs);
}

async function applySingleMigration(executor: MigrationExecutor, migration: Migration): Promise<boolean> {
  const record: MigrationFollowUp = { sql: recordMigrationSql, values: [migration.name, migration.checksum] };
  if (migration.concurrently) {
    await executor.outsideTransaction(migration.sql);
    await executor.inTransaction(record.sql, record.values);
    return true;
  }
  await executor.inTransaction(unwrapOuterTransaction(migration.sql), undefined, record);
  return false;
}

function sqlStateOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

// A blocking pg_advisory_lock keeps a snapshot open while it waits, and the lock holder's
// CREATE INDEX CONCURRENTLY waits for that snapshot: a deadlock. Polling holds no snapshot between tries.
// The budget is elapsed time, not a try count, so slow lock queries cannot stretch the wait past timeoutMs.
async function acquireMigrationLock(
  executor: MigrationExecutor,
  lock: MigrationLock,
  clock: MigrationClock,
): Promise<void> {
  const deadline = clock.now() + lock.timeoutMs;
  for (;;) {
    const [row] = await executor.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [
      lock.key,
    ]);
    if (row?.locked === true) return;
    if (deadline - clock.now() < lock.retryMs) break;
    await clock.sleep(lock.retryMs);
  }
  throw new MigrationLockTimeoutFailure({ code: "MIGRATION_LOCK_TIMEOUT", timeoutMs: lock.timeoutMs });
}

async function releaseMigrationLock(executor: MigrationExecutor, lock: MigrationLock): Promise<void> {
  try {
    await executor.inTransaction("SELECT pg_advisory_unlock($1)", [lock.key]);
  } catch {
    // Closing the migration session releases a session lock, so the caller's close still frees it.
    executor.logger.error("Migration lock release failed");
  }
}

/**
 * Applies pending migrations once, in name order, under the database-wide migration lock.
 * A second runner waits for the lock, then finds every migration recorded and skips it.
 * A failed migration rolls back alone and stops the run with `MigrationFailure`.
 */
export async function runMigrations(
  executor: MigrationExecutor,
  migrations: readonly Migration[],
  lock: MigrationLock,
  clock: MigrationClock = systemClock,
): Promise<MigrationResult> {
  await acquireMigrationLock(executor, lock, clock);
  try {
    return await applyPendingMigrations(executor, migrations);
  } finally {
    await releaseMigrationLock(executor, lock);
  }
}

async function applyPendingMigrations(
  executor: MigrationExecutor,
  migrations: readonly Migration[],
): Promise<MigrationResult> {
  await executor.inTransaction(bootstrapLedgerSql);
  const appliedRows = await executor.query<{ name: string; checksum: string }>(
    "SELECT name, checksum FROM app.schema_migrations",
  );
  const appliedByName = new Map(appliedRows.map((row) => [row.name, row.checksum]));
  const applied: string[] = [];
  const skipped: string[] = [];
  const concurrent: string[] = [];

  for (const migration of migrations) {
    const checksum = appliedByName.get(migration.name);
    if (checksum !== undefined) {
      if (checksum !== migration.checksum) {
        throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["migration"] });
      }
      skipped.push(migration.name);
      continue;
    }
    try {
      if (await applySingleMigration(executor, migration)) concurrent.push(migration.name);
    } catch (error) {
      throw new MigrationFailure({
        code: "MIGRATION_FAILED",
        migration: migration.name,
        applied: [...applied],
        sqlState: sqlStateOf(error),
      });
    }
    applied.push(migration.name);
  }
  return { applied, skipped, concurrent };
}
