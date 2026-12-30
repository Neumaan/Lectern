import {
  createDatabase,
  parseAppDatabaseEnv,
  provisionAccount,
  type Database,
  type DatabasePool,
  type TenantTransaction,
} from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { afterAll, beforeAll } from "vitest";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createWork, grantCredits, readWallet, type CreditRules, type NewGrant } from "../index.ts";

export const start = new Date("2026-12-01T09:30:00.000Z");
export const hoursLater = (hours: number) => new Date(start.getTime() + hours * 3_600_000);
export const daysLater = (days: number) => hoursLater(24 * days);

export const rules: CreditRules = {
  version: 3,
  providerCostMicrosPerCredit: 10_000,
  minimumChargeCredits: 1,
  estimateMarginPercent: 25,
  unknownCostHoldHours: 24,
};

/** Two provider calls expected to cost 10 and 30 credits: Estimate 40, hold 50. */
export const steps = [
  { key: "research", expectedCostMicros: 100_000 },
  { key: "write", expectedCostMicros: 300_000 },
];

type InTenant = <T>(work: (tx: TenantTransaction) => Promise<T>) => Promise<T>;

/** Every ledger entry, oldest first, as "kind amount batch". */
async function listEntries(inTenant: InTenant): Promise<string[]> {
  const rows = await inTenant((tx) =>
    tx.execute<{ entry: string }>(
      `SELECT entry.kind || ' ' || entry.amount || ' ' || batch.source_key AS entry
        FROM app.credit_entries AS entry JOIN app.credit_grants AS batch ON batch.id = entry.grant_id
        ORDER BY entry.id`,
    ),
  );
  return rows.map((row) => row.entry);
}

/** Batches whose ledger entries do not add up to what the batch says is left. */
const listUnbalanced = (inTenant: InTenant) =>
  inTenant((tx) =>
    tx.execute(
      `SELECT batch.source_key, batch.remaining, sum(entry.amount)::int AS entries
        FROM app.credit_grants AS batch LEFT JOIN app.credit_entries AS entry ON entry.grant_id = batch.id
        GROUP BY batch.id, batch.source_key, batch.remaining
        HAVING batch.remaining IS DISTINCT FROM sum(entry.amount)`,
    ),
  );

function openAccount(database: Database, tenantId: TenantId) {
  const state = { now: start, rules, paidAccess: true };
  const logs: unknown[] = [];
  const inTenant: InTenant = (work) => database.withTenant(tenantId, work);
  const work = createWork({
    database,
    logger: createLogger({ write: (line) => void logs.push(JSON.parse(line)) }),
    now: () => state.now,
    rules: () => Promise.resolve(state.rules),
    paidAccess: () => Promise.resolve(state.paidAccess),
  });
  return {
    tenantId,
    state,
    logs,
    work,
    inTenant,
    grant(key: string, credits: number, more: Partial<NewGrant> = {}) {
      const grant: NewGrant = { source: "pack", key, credits, startsAt: start, expiresAt: daysLater(30), ...more };
      return inTenant((tx) => grantCredits(tx, grant, state.now));
    },
    wallet: () => inTenant((tx) => readWallet(tx, state.now)),
    entries: () => listEntries(inTenant),
    unbalanced: () => listUnbalanced(inTenant),
  };
}

/**
 * Migrates one database per test file. Returns a function that opens a new account on it as the application role,
 * with a clock the test moves.
 */
export function creditAccounts() {
  let pool: DatabasePool;
  let accounts = 0;
  beforeAll(async () => {
    pool = await createMigratedPglitePool({ useRuntimeRole: true });
  }, 60_000);
  afterAll(() => pool.end());
  return async () => {
    accounts += 1;
    const identity = { provider: "clerk" as const, subject: `user_${accounts}` };
    const { tenantId } = await provisionAccount(pool, { ...identity, settings: {}, now: start });
    return openAccount(createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool), tenantId);
  };
}

export type CreditAccount = ReturnType<typeof openAccount>;
