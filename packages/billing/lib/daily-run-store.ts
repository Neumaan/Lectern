import type { Database, TenantTransaction } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { z } from "zod";
import { dayMs } from "./access.ts";
import type { DodoSettings } from "./dodo-client.ts";
import type { DodoPayment } from "./dodo-records.ts";
import { errorSummary } from "./error-summary.ts";
import type { AccessEndedNotifier } from "./sync.ts";

export const defaultBatchSize = 25;
export const maxDuePageSize = 1_000;
const runLeaseMs = 15 * 60_000;
export const openOrderLookbackDays = 3;

const lockRowSchema = z.object({ locked: z.boolean() });
const lastRunRowSchema = z.object({ started_at: z.date() });
const countRowSchema = z.object({ n: z.int().min(0) });
export const dueTenantRowSchema = z.object({ tenant_id: tenantIdSchema });
const catchUpStateSchema = z.object({ has_any: z.boolean(), ran_yesterday: z.boolean() });
const tenantAccountSchema = z.object({ dodo_customer_id: z.string().nullable() });
const tenantDueSubSchema = z.object({
  id: z.string(),
  dodo_subscription_id: z.string(),
  ended_at: z.date().nullable(),
  dodo_status: z.string(),
});
export type TenantDueSub = z.infer<typeof tenantDueSubSchema>;
const tenantOpenOrderSchema = z.object({
  id: z.string(),
  dodo_payment_id: z.string().nullable(),
  payment_subscription_id: z.string().nullable(),
  dodo_subscription_id: z.string().nullable(),
});

export type DailyRunLogger = {
  info: (obj: Record<string, unknown>, msg?: string) => void;
  warn: (obj: Record<string, unknown>, msg?: string) => void;
};

export type DailyRunOptions = AccessEndedNotifier & {
  database: Pick<Database, "withTenant">;
  operationsTenantId: TenantId;
  dodo: DodoSettings;
  deadlineMs: number;
  now: () => Date;
  batchSize?: number | undefined;
  maxTenants?: number | undefined;
  logger?: DailyRunLogger | undefined;
  listRecentRefunds?: ((since: Date, signal: AbortSignal) => Promise<string[]>) | undefined;
  listRecentDisputes?: ((since: Date, signal: AbortSignal) => Promise<string[]>) | undefined;
  listCustomerPayments?: ((customerId: string, signal: AbortSignal) => Promise<DodoPayment[]>) | undefined;
  syncPriceChanges?: ((tenantId: TenantId, now: Date) => Promise<void>) | undefined;
  queueReminders?: ((tenantId: TenantId, now: Date) => Promise<void>) | undefined;
  retryStoppedBans?: ((tenantId: TenantId, now: Date) => Promise<void>) | undefined;
  onNewFindings?: ((count: number) => Promise<void> | void) | undefined;
};

export type DailyRunResult =
  | { status: "already_ran"; runDate: string }
  | {
      status: "completed";
      runDate: string;
      processedTenants: number;
      failedTenants: number;
      syncedPayments: number;
      syncedSubscriptions: number;
      endedSubscriptions: number;
      releasedHolds: number;
      findingsCount: number;
      reversalsIncomplete?: true | undefined;
    };

export type ClaimResult = { claimed: false } | { claimed: true; refundsSince: Date; initialFindings: number };

export type TenantDueWork = {
  dueSubs: z.infer<typeof tenantDueSubSchema>[];
  openOrders: z.infer<typeof tenantOpenOrderSchema>[];
  dodoCustomerId: string | undefined;
  overdueHoldCount: number;
  waitingEmailCount: number;
};

export type TenantRunCounters = {
  syncedPayments: number;
  syncedSubscriptions: number;
  endedSubscriptions: number;
  releasedHolds: number;
};

/** Formats a Date as its UTC `YYYY-MM-DD` calendar date. */
export function utcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const dueSubsSql = `
  SELECT sub.id, sub.dodo_subscription_id, sub.ended_at, sub.dodo_status
    FROM app.subscriptions AS sub
    LEFT JOIN LATERAL (
      SELECT term.ends_at FROM app.subscription_terms AS term
      WHERE term.tenant_id = sub.tenant_id AND term.subscription_id = sub.id
      ORDER BY term.ends_at DESC LIMIT 1
    ) AS latest ON true
    WHERE sub.tenant_id = app.current_tenant_id()
      AND ((sub.ended_at IS NULL AND (latest.ends_at IS NULL OR latest.ends_at <= $1::timestamptz))
        OR (sub.ended_at IS NOT NULL AND sub.dodo_status <> 'cancelled'))`;

const openOrdersSql = `
  SELECT o.id, p.dodo_payment_id, p.dodo_subscription_id AS payment_subscription_id, s.dodo_subscription_id
    FROM app.billing_orders AS o
    LEFT JOIN LATERAL (
      SELECT dodo_payment_id, dodo_subscription_id FROM app.payments
      WHERE tenant_id = o.tenant_id AND order_id = o.id
      ORDER BY (status = 'succeeded') DESC, charged_at DESC LIMIT 1
    ) AS p ON true
    LEFT JOIN LATERAL (
      SELECT dodo_subscription_id FROM app.subscriptions
      WHERE tenant_id = o.tenant_id AND order_id = o.id
      ORDER BY (ended_at IS NULL) DESC, created_at DESC LIMIT 1
    ) AS s ON true
    WHERE o.tenant_id = app.current_tenant_id()
      AND o.status = 'open'
      AND o.created_at >= $1::timestamptz`;

/** Checks whether startup needs a catch-up run for a missed day, without polling between runs. */
export async function shouldRunCatchUp(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
  now: Date,
  schedule: { hourUtc: number; minuteUtc: number },
): Promise<boolean> {
  const scheduledToday = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    schedule.hourUtc,
    schedule.minuteUtc,
  );
  if (now.getTime() >= scheduledToday) {
    const rows = await database.withTenant(operationsTenantId, (tx) =>
      tx.execute(
        `SELECT 1 FROM app.billing_runs
          WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date AND completed_at IS NOT NULL LIMIT 1`,
        [utcDateKey(now)],
      ),
    );
    return rows.length === 0;
  }
  const yesterday = utcDateKey(new Date(now.getTime() - dayMs));
  const [row] = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute(
      `SELECT EXISTS (SELECT 1 FROM app.billing_runs WHERE tenant_id = app.current_tenant_id()) AS has_any,
        EXISTS (SELECT 1 FROM app.billing_runs
          WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date AND completed_at IS NOT NULL) AS ran_yesterday`,
      [yesterday],
    ),
  );
  const state = catchUpStateSchema.parse(row);
  return state.has_any && !state.ran_yesterday;
}

export function claimDailyRun(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
  runDate: string,
  startedAt: Date,
): Promise<ClaimResult> {
  return database.withTenant(operationsTenantId, async (tx) => {
    const lockKey = `billing-daily:${operationsTenantId}:${runDate}`;
    const [lockRow] = await tx.execute("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked", [
      lockKey,
    ]);
    if (!lockRowSchema.parse(lockRow).locked) return { claimed: false };
    const [lastRunRow] = await tx.execute(
      `SELECT started_at FROM app.billing_runs
        WHERE tenant_id = app.current_tenant_id() AND completed_at IS NOT NULL AND run_date < $1::date
        ORDER BY run_date DESC LIMIT 1`,
      [runDate],
    );
    const leaseUntil = new Date(startedAt.getTime() + runLeaseMs);
    const inserted = await tx.execute(
      `INSERT INTO app.billing_runs (tenant_id, run_date, started_at, lease_until)
        VALUES (app.current_tenant_id(), $1::date, $2::timestamptz, $3::timestamptz)
        ON CONFLICT (tenant_id, run_date) DO UPDATE
          SET completed_at = app.billing_runs.completed_at, lease_until = EXCLUDED.lease_until
          WHERE app.billing_runs.completed_at IS NULL
            AND (app.billing_runs.lease_until IS NULL OR app.billing_runs.lease_until <= $2::timestamptz)
        RETURNING 1 AS claimed`,
      [runDate, startedAt, leaseUntil],
    );
    if (inserted.length === 0) return { claimed: false };
    const [findingsRow] = await tx.execute(
      "SELECT COUNT(*)::int AS n FROM app.billing_mismatches WHERE tenant_id = app.current_tenant_id()",
    );
    const refundsSince =
      lastRunRow === undefined
        ? new Date(startedAt.getTime() - openOrderLookbackDays * dayMs)
        : new Date(lastRunRowSchema.parse(lastRunRow).started_at.getTime() - dayMs);
    return { claimed: true, refundsSince, initialFindings: countRowSchema.parse(findingsRow).n };
  });
}

export async function readTenantDueWork(
  tx: TenantTransaction,
  runStartedAt: Date,
  openOrderSince: Date,
): Promise<TenantDueWork> {
  const dueSubRows = await tx.execute(dueSubsSql, [runStartedAt]);
  const openOrderRows = await tx.execute(openOrdersSql, [openOrderSince]);
  const [accountRow] = await tx.execute(
    "SELECT dodo_customer_id FROM app.billing_accounts WHERE tenant_id = app.current_tenant_id()",
  );
  const [holdRow] = await tx.execute(
    `SELECT COUNT(*)::int AS n FROM app.credit_holds
      WHERE tenant_id = app.current_tenant_id() AND status IN ('open', 'unknown') AND deadline <= $1::timestamptz`,
    [runStartedAt],
  );
  const [emailRow] = await tx.execute(
    `SELECT COUNT(*)::int AS n FROM app.email_messages
      WHERE tenant_id = app.current_tenant_id() AND status = 'pending' AND next_attempt_at <= $1::timestamptz`,
    [runStartedAt],
  );
  return {
    dueSubs: dueSubRows.map((row) => tenantDueSubSchema.parse(row)),
    openOrders: openOrderRows.map((row) => tenantOpenOrderSchema.parse(row)),
    dodoCustomerId:
      accountRow === undefined ? undefined : (tenantAccountSchema.parse(accountRow).dodo_customer_id ?? undefined),
    overdueHoldCount: countRowSchema.parse(holdRow).n,
    waitingEmailCount: countRowSchema.parse(emailRow).n,
  };
}

export async function updateDailyRunCursor(options: DailyRunOptions, runDate: string): Promise<void> {
  const cursorAt = options.now();
  const nextLease = new Date(cursorAt.getTime() + runLeaseMs);
  await options.database.withTenant(options.operationsTenantId, (tx) =>
    tx.execute(
      `UPDATE app.billing_runs SET last_cursor_at = $2::timestamptz, lease_until = $3::timestamptz
        WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date`,
      [runDate, cursorAt, nextLease],
    ),
  );
}

export async function releaseDailyRunLease(options: DailyRunOptions, runDate: string): Promise<void> {
  try {
    await options.database.withTenant(options.operationsTenantId, (tx) =>
      tx.execute(
        `UPDATE app.billing_runs SET lease_until = NULL
          WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date`,
        [runDate],
      ),
    );
  } catch (error) {
    options.logger?.warn({ runDate, errCode: errorSummary(error) }, "Daily billing run lease release failed");
  }
}

export async function finalizeDailyRun(
  options: DailyRunOptions,
  input: { runDate: string; initialFindings: number; reversalsIncomplete: boolean },
): Promise<number> {
  const completedAt = options.now();
  return options.database.withTenant(options.operationsTenantId, async (tx) => {
    const [findingsRow] = await tx.execute(
      "SELECT COUNT(*)::int AS n FROM app.billing_mismatches WHERE tenant_id = app.current_tenant_id()",
    );
    const newFindings = Math.max(0, countRowSchema.parse(findingsRow).n - input.initialFindings);
    await tx.execute(
      `UPDATE app.billing_runs
        SET completed_at = CASE WHEN $4::boolean THEN completed_at ELSE $2::timestamptz END,
            last_cursor_at = COALESCE(last_cursor_at, $2::timestamptz),
            findings_count = $3,
            lease_until = NULL
        WHERE tenant_id = app.current_tenant_id() AND run_date = $1::date`,
      [input.runDate, completedAt, newFindings, input.reversalsIncomplete],
    );
    return newFindings;
  });
}
