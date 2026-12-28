import { ConnectionFailure, ValidationFailure } from "@acme/errors";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { Pool } from "pg";
import {
  provisionAccount,
  resolveAccount,
  type Account,
  type ProviderIdentity,
  type ProvisionAccountInput,
} from "./accounts.ts";
import { UnknownCommitOutcomeFailure } from "./errors.ts";
import type { DatabaseClient, DatabasePool } from "./pool.d.ts";
import type { AppDatabaseSettings } from "./settings.ts";

export type { DatabaseClient, DatabasePool } from "./pool.d.ts";

export type TenantTransaction = {
  execute<T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<readonly T[]>;
  currentTenantId(): Promise<TenantId>;
};

export type DatabaseReadiness =
  | { readonly status: "ready" }
  | { readonly status: "unavailable"; readonly reason: "CONNECTION_FAILED" };

export type Database = {
  resolveAccount(identity: ProviderIdentity): Promise<Account | undefined>;
  provisionAccount(input: ProvisionAccountInput): Promise<Account>;
  withTenant<T>(tenantId: TenantId, work: (tx: TenantTransaction) => Promise<T>): Promise<T>;
  checkReadiness(): Promise<DatabaseReadiness>;
  close(): Promise<void>;
};

const transientSuspendCodes = new Set(["57P01", "57P02", "57P03"]);
const ambiguousCommitCodes = new Set(["08003", "08006", "ECONNRESET", "ETIMEDOUT"]);

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function isAmbiguousError(error: unknown): boolean {
  const code = errorCode(error);
  return code !== undefined && ambiguousCommitCodes.has(code);
}

async function withAmbiguousOutcomeGuard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isAmbiguousError(error)) {
      throw new UnknownCommitOutcomeFailure({ code: "UNKNOWN_COMMIT_OUTCOME" });
    }
    throw error;
  }
}

export function createPgPool(settings: AppDatabaseSettings, logger = createLogger()): DatabasePool {
  const pool = new Pool({
    connectionString: settings.appUrl,
    connectionTimeoutMillis: settings.connectTimeoutMs,
    idleTimeoutMillis: settings.idleTimeoutMs,
    statement_timeout: settings.statementTimeoutMs,
    max: settings.maxConnections,
  });
  pool.on("error", (error) => {
    logger.error({ errCode: errorCode(error) ?? "CONNECTION_FAILED" }, "Database pool idle client error");
  });
  return {
    async connect() {
      const client = await pool.connect();
      return {
        async query<T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]) {
          const result = values === undefined ? await client.query(sql) : await client.query(sql, [...values]);
          return { rows: result.rows as readonly T[] };
        },
        release: (destroy) => client.release(destroy),
      };
    },
    async query<T extends Record<string, unknown>>(sql: string) {
      const query = { text: sql, query_timeout: settings.statementTimeoutMs };
      return { rows: (await pool.query<T>(query)).rows };
    },
    end: () => pool.end(),
  };
}

async function checkConnectionWithSuspendRetry(
  pool: DatabasePool,
  logger: ReturnType<typeof createLogger>,
): Promise<void> {
  for (let attempt = 0; attempt <= 1; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      const code = errorCode(error);
      if (code === undefined || !transientSuspendCodes.has(code) || attempt === 1) {
        logger.error({ errCode: code ?? "CONNECTION_FAILED" }, "Database readiness check failed");
        throw new ConnectionFailure({ code: "CONNECTION_FAILED" });
      }
    }
  }
}

function createTenantTransaction(client: DatabaseClient): TenantTransaction {
  return {
    execute: <Row extends Record<string, unknown>>(sql: string, values?: readonly unknown[]) =>
      withAmbiguousOutcomeGuard(async () => (await client.query<Row>(sql, values)).rows),
    async currentTenantId() {
      const rows = await client.query<{ current: string | null }>(
        "SELECT current_setting('app.tenant_id', true) AS current",
      );
      return tenantIdSchema.parse(rows.rows[0]?.current);
    },
  };
}

async function rollbackOrMarkBroken(
  client: DatabaseClient,
  logger: ReturnType<typeof createLogger>,
  tenantId: TenantId,
): Promise<boolean> {
  try {
    await client.query("ROLLBACK");
    return false;
  } catch {
    logger.error({ tenantId }, "Tenant transaction rollback failed");
    return true;
  }
}

async function runInTenantTransaction<T>(
  pool: DatabasePool,
  logger: ReturnType<typeof createLogger>,
  tenantId: TenantId,
  work: (tx: TenantTransaction) => Promise<T>,
): Promise<T> {
  const parsedTenant = tenantIdSchema.safeParse(tenantId);
  if (!parsedTenant.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["tenantId"] });
  }
  const client = await pool.connect();
  let destroyClient = false;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [parsedTenant.data]);
    const result = await work(createTenantTransaction(client));
    await withAmbiguousOutcomeGuard(() => client.query("COMMIT"));
    return result;
  } catch (error) {
    destroyClient =
      error instanceof UnknownCommitOutcomeFailure ||
      isAmbiguousError(error) ||
      (await rollbackOrMarkBroken(client, logger, parsedTenant.data));
    throw error;
  } finally {
    client.release(destroyClient);
  }
}

export function createDatabase(
  settings: AppDatabaseSettings,
  pool?: DatabasePool,
  logger = createLogger(),
): Database {
  const activePool = pool ?? createPgPool(settings, logger);
  return {
    resolveAccount: (identity) => resolveAccount(activePool, identity),
    provisionAccount: (input) => provisionAccount(activePool, input),
    withTenant: (tenantId, work) => runInTenantTransaction(activePool, logger, tenantId, work),
    async checkReadiness() {
      try {
        await checkConnectionWithSuspendRetry(activePool, logger);
        return { status: "ready" };
      } catch {
        return { status: "unavailable", reason: "CONNECTION_FAILED" };
      }
    },
    close: () => activePool.end(),
  };
}
