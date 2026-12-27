import { createLogger } from "@acme/logger";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { MigrationSessionFailure } from "./errors.ts";
import { splitSqlStatements, type MigrationExecutor, type MigrationFollowUp } from "./migrate.ts";
import type { DatabaseSettings } from "./settings.ts";

type MigrationSession = {
  readonly client: () => Promise<PoolClient>;
  readonly logger: ReturnType<typeof createLogger>;
  held: PoolClient | undefined;
  broken: MigrationSessionFailure["reason"] | undefined;
};

function pinSession(pool: Pool, logger: ReturnType<typeof createLogger>): MigrationSession {
  let pinned: Promise<PoolClient> | undefined;
  // A checked-out client that loses its connection emits `error`; without a listener the process crashes.
  const connectWatched = async () => {
    const client = await pool.connect();
    client.on("error", () => {
      session.broken ??= "CONNECTION_LOST";
      logger.error("Migration session connection lost");
    });
    return client;
  };
  const session: MigrationSession = {
    logger,
    held: undefined,
    broken: undefined,
    async client() {
      if (session.broken !== undefined) {
        throw new MigrationSessionFailure({ code: "MIGRATION_SESSION_LOST", reason: session.broken });
      }
      pinned ??= connectWatched();
      session.held = await pinned;
      return session.held;
    },
  };
  return session;
}

async function runClientTransaction(
  session: MigrationSession,
  sql: string,
  values?: readonly unknown[],
  followUp?: MigrationFollowUp,
): Promise<void> {
  const client = await session.client();
  try {
    await client.query("BEGIN");
    await (values === undefined ? client.query(sql) : client.query(sql, [...values]));
    if (followUp !== undefined) await client.query(followUp.sql, [...followUp.values]);
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      session.broken = "ROLLBACK_FAILED";
      session.logger.error("Migration transaction rollback failed");
    }
    throw error;
  }
}

/**
 * Every call runs on one direct session as the migration role, so the session-level migration lock
 * covers the whole run. A session whose rollback failed refuses further work instead of reconnecting
 * without the lock.
 */
export function createPgMigrationExecutor(settings: DatabaseSettings, logger = createLogger()): MigrationExecutor {
  const pool = new Pool({
    connectionString: settings.migrationUrl,
    connectionTimeoutMillis: settings.connectTimeoutMs,
    idleTimeoutMillis: settings.idleTimeoutMs,
    statement_timeout: settings.statementTimeoutMs,
    max: 1,
  });
  pool.on("error", () => {
    logger.error("Migration pool idle client error");
  });
  const session = pinSession(pool, logger);
  return {
    logger,
    inTransaction: (sql, values, followUp) => runClientTransaction(session, sql, values, followUp),
    async outsideTransaction(sql) {
      const client = await session.client();
      for (const statement of splitSqlStatements(sql)) {
        await client.query(statement);
      }
    },
    async query<T extends QueryResultRow>(sql: string, values?: readonly unknown[]): Promise<readonly T[]> {
      const client = await session.client();
      return (await (values === undefined ? client.query<T>(sql) : client.query<T>(sql, [...values]))).rows;
    },
    async close() {
      session.held?.release(session.broken !== undefined);
      await pool.end();
    },
  };
}
