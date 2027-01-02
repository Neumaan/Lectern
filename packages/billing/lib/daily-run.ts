import type { TenantId } from "@acme/ids";
import { dayMs } from "./access.ts";
import {
  claimDailyRun,
  defaultBatchSize,
  dueTenantRowSchema,
  finalizeDailyRun,
  maxDuePageSize,
  openOrderLookbackDays,
  releaseDailyRunLease,
  updateDailyRunCursor,
  utcDateKey,
  type DailyRunOptions,
  type DailyRunResult,
  type TenantRunCounters,
} from "./daily-run-store.ts";
import { processDueTenant, syncReversedPayments } from "./daily-run-tenant.ts";
import { errorSummary } from "./error-summary.ts";
import type { SyncOptions } from "./sync.ts";

export {
  shouldRunCatchUp,
  utcDateKey,
  type DailyRunLogger,
  type DailyRunOptions,
  type DailyRunResult,
} from "./daily-run-store.ts";

type PageTotals = TenantRunCounters & { processedTenants: number; failedTenants: number };
type PageContext = { runDate: string; runStartedAt: Date; openOrderSince: Date; graceDays: number };

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

async function runTenantBatch(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  input: { batch: readonly TenantId[]; ctx: PageContext; totals: PageTotals },
): Promise<void> {
  const { batch, ctx, totals } = input;
  for (const tenantId of batch) {
    try {
      const result = await processDueTenant(options, syncOpts, tenantId, ctx);
      totals.syncedPayments += result.syncedPayments;
      totals.syncedSubscriptions += result.syncedSubscriptions;
      totals.endedSubscriptions += result.endedSubscriptions;
      totals.releasedHolds += result.releasedHolds;
      totals.processedTenants += 1;
    } catch (error) {
      totals.failedTenants += 1;
      options.logger?.warn({ tenantId, errCode: errorSummary(error) }, "Daily billing tenant pass failed");
    }
  }
  await updateDailyRunCursor(options, ctx.runDate);
}

async function listDueTenantPage(
  options: DailyRunOptions,
  ctx: PageContext,
  input: { pageLimit: number; afterTenantId: TenantId | null },
): Promise<TenantId[]> {
  const pageRows = await options.database.withTenant(options.operationsTenantId, (tx) =>
    tx.execute(
      "SELECT tenant_id FROM app.list_due_billing_tenants($1::timestamptz, $2::timestamptz, $3::integer, $4::uuid)",
      [ctx.runStartedAt, ctx.openOrderSince, input.pageLimit, input.afterTenantId],
    ),
  );
  return pageRows.map((row) => dueTenantRowSchema.parse(row).tenant_id);
}

function nextDuePageLimit(maxTenants: number | undefined, seenTenants: number, batchSize: number): number {
  const explicitMax = maxTenants !== undefined ? Math.max(1, maxTenants) : undefined;
  const remaining = explicitMax === undefined ? maxDuePageSize : explicitMax - seenTenants;
  if (remaining <= 0) return 0;
  return Math.min(remaining, batchSize, maxDuePageSize);
}

async function processDueTenantPages(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  ctx: PageContext,
): Promise<PageTotals> {
  const totals: PageTotals = {
    syncedPayments: 0,
    syncedSubscriptions: 0,
    endedSubscriptions: 0,
    releasedHolds: 0,
    processedTenants: 0,
    failedTenants: 0,
  };
  const batchSize = Math.max(1, options.batchSize ?? defaultBatchSize);
  let afterTenantId: TenantId | null = null;
  let seenTenants = 0;
  for (;;) {
    const pageLimit = nextDuePageLimit(options.maxTenants, seenTenants, batchSize);
    if (pageLimit <= 0) break;
    const pageIds = await listDueTenantPage(options, ctx, { pageLimit, afterTenantId });
    if (pageIds.length === 0) break;
    for (const batch of chunkItems(pageIds, batchSize)) {
      await runTenantBatch(options, syncOpts, { batch, ctx, totals });
    }
    seenTenants += pageIds.length;
    const lastId = pageIds.at(-1);
    if (pageIds.length < pageLimit || lastId === undefined) break;
    afterTenantId = lastId;
  }
  return totals;
}

async function reportDailyRunOutcome(
  options: DailyRunOptions,
  summary: Omit<Extract<DailyRunResult, { status: "completed" }>, "status" | "reversalsIncomplete">,
  listFailed: boolean,
): Promise<DailyRunResult> {
  if (summary.findingsCount > 0 && options.onNewFindings !== undefined) {
    try {
      await options.onNewFindings(summary.findingsCount);
    } catch (error) {
      options.logger?.warn({ errCode: errorSummary(error) }, "Daily billing findings notification failed");
    }
  }
  if (listFailed) {
    options.logger?.warn(
      summary,
      "Daily billing run finished with incomplete reversal sync; completion watermark not advanced",
    );
    return { status: "completed", ...summary, reversalsIncomplete: true };
  }
  options.logger?.info(summary, "Daily billing run completed");
  return { status: "completed", ...summary };
}

async function runClaimedDailyWork(
  options: DailyRunOptions,
  input: { runDate: string; now: Date; refundsSince: Date },
) {
  const graceDays = typeof options.graceDays === "function" ? await options.graceDays() : (options.graceDays ?? 0);
  const syncOpts: SyncOptions = {
    database: options.database,
    operationsTenantId: options.operationsTenantId,
    dodo: options.dodo,
    deadlineMs: options.deadlineMs,
    now: options.now,
    graceDays,
    onAccessEnded: options.onAccessEnded,
    deliverNotices: options.deliverNotices,
  };
  const reversalResult = await syncReversedPayments(options, syncOpts, input.refundsSince);
  const openOrderSince = new Date(input.now.getTime() - openOrderLookbackDays * dayMs);
  const totals = await processDueTenantPages(options, syncOpts, {
    runDate: input.runDate,
    runStartedAt: input.now,
    openOrderSince,
    graceDays,
  });
  return { reversalResult, totals };
}

/**
 * Runs at most one daily billing check per UTC date across restarts and instances.
 * Repairs missed first-payment, refund and dispute events, cancels expired grace subscriptions in Dodo,
 * releases overdue holds, invokes optional hooks and delivers waiting email one tenant context at a time.
 */
export async function runDailyBillingPass(
  options: DailyRunOptions,
  now: Date = options.now(),
): Promise<DailyRunResult> {
  const runDate = utcDateKey(now);
  const claim = await claimDailyRun(options.database, options.operationsTenantId, runDate, now);
  if (!claim.claimed) return { status: "already_ran", runDate };
  let finalized = false;
  try {
    const { reversalResult, totals } = await runClaimedDailyWork(options, {
      runDate,
      now,
      refundsSince: claim.refundsSince,
    });
    const findingsCount = await finalizeDailyRun(options, {
      runDate,
      initialFindings: claim.initialFindings,
      reversalsIncomplete: reversalResult.listFailed,
    });
    finalized = true;
    const summary = {
      runDate,
      ...totals,
      syncedPayments: reversalResult.synced + totals.syncedPayments,
      findingsCount,
    };
    return await reportDailyRunOutcome(options, summary, reversalResult.listFailed);
  } finally {
    if (!finalized) await releaseDailyRunLease(options, runDate);
  }
}
