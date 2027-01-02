import {
  reconcilePriceChangeForTenant,
  reportNewFindings,
  retryDisabledAccountStops,
  runDailyBillingPass,
  shouldRunCatchUp,
  type BillingSettings,
} from "@acme/billing";
import { billingCatalogFor } from "@acme/config";
import { getActiveConfigEnvelope, type Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { startBillingDailyTimer } from "./billing-daily-timer.ts";
import type { BillingNotices } from "./billing-notices.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import type { SentryReporter } from "./sentry.ts";

const dueTenantRowSchema = z.object({ tenant_id: tenantIdSchema });
const catalogReconcilePageSize = 100;
const openOrderLookbackMs = 3 * 86_400_000;

type ApiFastify<TLogger extends FastifyBaseLogger> = FastifyInstance<
  RawServerDefault,
  IncomingMessage,
  ServerResponse,
  TLogger
>;

type CatalogReader = () => Promise<ReturnType<typeof billingCatalogFor> & { version: number }>;

type BillingRuntimeDeps = {
  database: Database;
  operationsTenantId: TenantId;
  store: PublicSettingsStore;
  billing: BillingSettings;
  billingNotices: BillingNotices | undefined;
  logger: Pick<FastifyBaseLogger, "info" | "warn">;
};

function createBillingCatalogReader(
  database: Database,
  operationsTenantId: TenantId,
  store: PublicSettingsStore,
): CatalogReader {
  return async () => {
    const active = await database.withTenant(operationsTenantId, (tx) =>
      getActiveConfigEnvelope(tx, operationsTenantId),
    );
    const { settings, settingsVersion } = active ?? (await store.read());
    return { ...billingCatalogFor(settings), version: settingsVersion };
  };
}

function createPriceChangeReconciler(
  deps: Pick<BillingRuntimeDeps, "database" | "billing" | "billingNotices">,
  readDailySettings: CatalogReader,
) {
  const { database, billing, billingNotices } = deps;
  return async (tenantId: TenantId) => {
    const catalog = await readDailySettings();
    await reconcilePriceChangeForTenant(
      {
        database,
        now: () => new Date(),
        catalog: () => Promise.resolve(catalog),
        selling: { dodo: billing.dodo },
        graceDays: catalog.graceDays,
        ...(billingNotices?.queuePriceChangingEmail === undefined
          ? {}
          : { queuePriceChangingEmail: billingNotices.queuePriceChangingEmail }),
        ...(billingNotices?.deliverNotices === undefined ? {} : { deliverNotices: billingNotices.deliverNotices }),
      },
      tenantId,
    );
  };
}

async function reconcileTenantBatch(
  tenantIds: readonly TenantId[],
  reconcileTenant: (tenantId: TenantId) => Promise<void>,
  logger: Pick<FastifyBaseLogger, "warn">,
): Promise<void> {
  for (const tenantId of tenantIds) {
    try {
      await reconcileTenant(tenantId);
    } catch (error) {
      logger.warn(
        { tenantId, errCode: error instanceof Error ? error.name : "UNKNOWN_ERROR" },
        "Catalog price change reconciliation failed for tenant",
      );
    }
  }
}

async function reconcileActivePriceChanges(
  database: Database,
  operationsTenantId: TenantId,
  reconcileTenant: (tenantId: TenantId) => Promise<void>,
  logger: Pick<FastifyBaseLogger, "warn">,
): Promise<void> {
  const now = new Date();
  const openOrderSince = new Date(now.getTime() - openOrderLookbackMs);
  let afterTenantId: TenantId | null = null;
  for (;;) {
    const rows = await database.withTenant(operationsTenantId, (tx) =>
      tx.execute(
        "SELECT tenant_id FROM app.list_due_billing_tenants($1::timestamptz, $2::timestamptz, $3::integer, $4::uuid)",
        [now, openOrderSince, catalogReconcilePageSize, afterTenantId],
      ),
    );
    const tenantIds = rows.map((row) => dueTenantRowSchema.parse(row).tenant_id);
    if (tenantIds.length === 0) break;
    await reconcileTenantBatch(tenantIds, reconcileTenant, logger);
    afterTenantId = tenantIds.at(-1) ?? null;
    if (tenantIds.length < catalogReconcilePageSize || afterTenantId === null) break;
  }
}

export function createCatalogPublishedHook(deps: BillingRuntimeDeps): () => Promise<void> {
  return () => {
    const readDailySettings = createBillingCatalogReader(deps.database, deps.operationsTenantId, deps.store);
    const reconcileTenant = createPriceChangeReconciler(deps, readDailySettings);
    return reconcileActivePriceChanges(deps.database, deps.operationsTenantId, reconcileTenant, deps.logger);
  };
}

function buildDailyPassOptions(
  deps: BillingRuntimeDeps & { sentry?: SentryReporter | undefined },
  readDailySettings: CatalogReader,
  reconcileTenant: (tenantId: TenantId) => Promise<void>,
) {
  const { database, operationsTenantId, billing, billingNotices, logger, sentry } = deps;
  return {
    database,
    operationsTenantId,
    dodo: billing.dodo,
    deadlineMs: billing.purchaseSync.deadlineMs,
    now: () => new Date(),
    logger,
    graceDays: async () => (await readDailySettings()).graceDays,
    ...(billingNotices ?? {}),
    syncPriceChanges: reconcileTenant,
    retryStoppedBans: async (tenantId: TenantId) => {
      await retryDisabledAccountStops(
        { database, dodo: billing.dodo, deadlineMs: billing.purchaseSync.deadlineMs, logger },
        tenantId,
      );
    },
    onNewFindings: async (count: number) => {
      if (sentry !== undefined) {
        await reportNewFindings(count, (n) => sentry.captureBillingFindings(n));
      }
    },
  };
}

export function attachBillingDailyTimer<TLogger extends FastifyBaseLogger>(
  api: ApiFastify<TLogger>,
  deps: BillingRuntimeDeps & { sentry?: SentryReporter | undefined },
): void {
  const readDailySettings = createBillingCatalogReader(deps.database, deps.operationsTenantId, deps.store);
  const reconcileTenant = createPriceChangeReconciler(deps, readDailySettings);
  const passOptions = buildDailyPassOptions(deps, readDailySettings, reconcileTenant);
  const dailyTimer = startBillingDailyTimer({
    readRunTimeUtc: async () => (await readDailySettings()).dailyRunUtc,
    shouldRunCatchUp: (now, hourUtc, minuteUtc) =>
      shouldRunCatchUp(deps.database, deps.operationsTenantId, now, { hourUtc, minuteUtc }),
    runPass: (now) => runDailyBillingPass(passOptions, now),
    logger: deps.logger,
  });
  api.addHook("onClose", () => {
    dailyTimer.stop();
  });
}
