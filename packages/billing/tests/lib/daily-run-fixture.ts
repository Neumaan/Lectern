import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { onTestFinished } from "vitest";
import {
  addUtcMonths,
  createOperations,
  grantCredits,
  runDailyBillingPass,
  type DailyRunLogger,
  type DailyRunOptions,
} from "../../index.ts";
import { seedBillingOrder } from "../billing-test-seed.ts";
import { defaultOpsTenantId, putDodoPurchase } from "../dodo-records-fixture.ts";
import { startDodo } from "../../../../tests/fakes/dodo.ts";

export { defaultOpsTenantId };
export const baseTime = new Date("2027-02-01T03:00:00.000Z");

export function createTestLogger() {
  const entries: { level: "info" | "warn"; message: string | undefined; meta: Record<string, unknown> }[] = [];
  const logger: DailyRunLogger = {
    info: (obj, msg) => {
      entries.push({ level: "info", message: msg, meta: obj });
    },
    warn: (obj, msg) => {
      entries.push({ level: "warn", message: msg, meta: obj });
    },
  };
  return { logger, entries };
}

export async function setupDailyTestEnv<TAccount>(openAccount: (now: Date) => Promise<TAccount>, count: number) {
  const accounts = await Promise.all(Array.from({ length: count }, () => openAccount(baseTime)));
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const { logger, entries } = createTestLogger();
  return { accounts, dodo, logger, entries };
}

export function pickAccount<T>(accounts: readonly T[], index: number): T {
  const account = accounts[index];
  if (account === undefined) throw new Error(`Expected account at index ${index}`);
  return account;
}

export function createMeteredDatabase(database: Pick<Database, "withTenant">) {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    reset() {
      calls = 0;
    },
    withTenant: <T>(tenantId: TenantId, work: (tx: TenantTransaction) => Promise<T>) => {
      calls += 1;
      return database.withTenant(tenantId, work);
    },
  };
}

export async function seedSyncedDailySub(
  deps: {
    database: Pick<Database, "withTenant">;
    dodo: Awaited<ReturnType<typeof startDodo>>;
    ops: ReturnType<typeof createOperations>;
  },
  input: {
    tenantId: TenantId;
    requestKey: string;
    customerId: string;
    subId: string;
    payId: string;
    start: Date;
    end?: Date;
    sync?: boolean;
  },
): Promise<string> {
  const orderId = await seedBillingOrder(deps.database, input.tenantId, {
    requestKey: input.requestKey,
    customerId: input.customerId,
    createdAt: input.start,
  });
  putDodoPurchase(deps.dodo, {
    orderId,
    tenantId: input.tenantId,
    subId: input.subId,
    payId: input.payId,
    customerId: input.customerId,
    start: input.start,
    end: input.end ?? addUtcMonths(input.start, 1),
  });
  if (input.sync !== false) await deps.ops.syncPurchase({ kind: "payment", id: input.payId });
  return orderId;
}

export function makeDailyOps(
  database: Pick<Database, "withTenant">,
  dodo: Awaited<ReturnType<typeof startDodo>>,
  now: Date,
) {
  return createOperations({
    database,
    operationsTenantId: defaultOpsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => now,
  });
}

type DailyRunOverrides = {
  graceDays?: number;
  batchSize?: number;
  now?: () => Date;
  listRecentRefunds?: DailyRunOptions["listRecentRefunds"];
  listRecentDisputes?: DailyRunOptions["listRecentDisputes"];
  listCustomerPayments?: DailyRunOptions["listCustomerPayments"];
  deliverNotices?: DailyRunOptions["deliverNotices"];
  onNewFindings?: DailyRunOptions["onNewFindings"];
  syncPriceChanges?: DailyRunOptions["syncPriceChanges"];
};

function optionalDailyHooks(extra: DailyRunOverrides): Partial<DailyRunOptions> {
  return {
    ...(extra.graceDays !== undefined ? { graceDays: extra.graceDays } : {}),
    ...(extra.batchSize !== undefined ? { batchSize: extra.batchSize } : {}),
    ...(extra.listCustomerPayments !== undefined ? { listCustomerPayments: extra.listCustomerPayments } : {}),
    ...(extra.deliverNotices !== undefined ? { deliverNotices: extra.deliverNotices } : {}),
    ...(extra.onNewFindings !== undefined ? { onNewFindings: extra.onNewFindings } : {}),
    ...(extra.syncPriceChanges !== undefined ? { syncPriceChanges: extra.syncPriceChanges } : {}),
  };
}

export function runDailyPass(
  deps: {
    database: Pick<Database, "withTenant">;
    dodo: Awaited<ReturnType<typeof startDodo>>;
    logger: DailyRunLogger;
    at: Date;
  },
  extra: DailyRunOverrides = {},
) {
  return runDailyBillingPass(
    {
      database: deps.database,
      operationsTenantId: defaultOpsTenantId,
      dodo: deps.dodo.options,
      deadlineMs: 5_000,
      now: extra.now ?? (() => deps.at),
      logger: deps.logger,
      listRecentRefunds: extra.listRecentRefunds ?? (() => Promise.resolve([])),
      listRecentDisputes: extra.listRecentDisputes ?? (() => Promise.resolve([])),
      ...optionalDailyHooks(extra),
    },
    deps.at,
  );
}

export async function seedOverdueHoldAndEmail(
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  jan15: Date,
): Promise<void> {
  await database.withTenant(tenantId, async (tx) => {
    await grantCredits(
      tx,
      {
        source: "pack",
        key: "pack_hold",
        credits: 50,
        startsAt: jan15,
        expiresAt: new Date("2028-01-15T00:00:00.000Z"),
      },
      jan15,
    );
    await tx.execute(
      `INSERT INTO app.credit_holds (tenant_id, action_key, steps, settings_version,
          provider_cost_micros_per_credit, minimum_charge_credits, estimate_margin_percent,
          unknown_cost_hold_hours, estimate, amount, status, deadline, created_at)
        VALUES (app.current_tenant_id(), 'act_overdue', $1::jsonb, 1, 10000, 1, 25, 24, 10, 13,
          'unknown', $2::timestamptz, $3::timestamptz)`,
      [JSON.stringify([{ key: "s1", costMicros: 100_000 }]), new Date("2027-02-01T00:00:00.000Z"), jan15],
    );
    await tx.execute(
      `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", next_attempt_at, created_at)
        VALUES (app.current_tenant_id(), 'notice_waiting_1', 'accessEnded', '{}'::jsonb,
          $1::timestamptz, $2::timestamptz)`,
      [new Date("2027-02-01T00:00:00.000Z"), jan15],
    );
  });
}
