import {
  configPublishRequestSchema as publishRequestSchema,
  configRepairDeliveryRequestSchema as repairDeliveryRequestSchema,
  configReviewRequestSchema as reviewRequestSchema,
  configRollbackRequestSchema as rollbackRequestSchema,
} from "@acme/api-contract";
import { checkCatalog, offersNotForSale, type BillingSettings } from "@acme/billing";
import { canRepairConfigDelivery, evaluateConfigAccess, type ConfigAction, type ConfigActor } from "@acme/authz";
import {
  billingCatalogFor,
  retainsBillingKeys,
  changedSettingsFields,
  type ProductSettings,
  type PublishedSettingsEnvelope,
} from "@acme/config";
import {
  prepareConfigMutation,
  previousBillingCatalogs,
  UnknownCommitOutcomeFailure,
  computeConfigRequestHash,
  getActiveConfigEnvelope,
  getConfigVersion,
  listConfigHistory,
  lookupConfigReceipt,
  markConfigReceiptsDelivered,
  publishConfigVersion,
  rollbackConfigVersion,
  type ConfigMutationResult,
  type Database,
} from "@acme/db";
import { ForbiddenFailure, NotFoundFailure, ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { CatalogRefusedError, requireRecommendedPlan } from "./catalog-refusal.ts";
import { requireVisibleBilling, requireVisibleLabels } from "./label-profile.ts";
import type { DeliveryResult, PublicSettingsStore } from "./public-settings-store.ts";

type ConfigCommandOutcome = {
  readonly status: "delivered" | "pending_delivery";
  readonly activeVersion: number;
  readonly previousVersion: number | null;
  readonly resultingVersion: number;
  readonly sourceVersion: number | null;
  readonly replayed: boolean;
  readonly skippedAsStale: boolean;
  readonly envelope: PublishedSettingsEnvelope;
};

type ServiceDeps = {
  billing?: BillingSettings | undefined;
  database: Database;
  publicCopy: PublicSettingsStore;
  initial?: ProductSettings | undefined;
  onCatalogPublished?: (() => Promise<void> | void) | undefined;
  logger?: { warn: (obj: Record<string, unknown>, msg?: string) => void } | undefined;
};

function requireConfigAction(actor: ConfigActor | undefined, action: ConfigAction): ConfigActor {
  const decision = evaluateConfigAccess({ actor, action });
  if (!decision.allowed || actor === undefined) {
    throw new ForbiddenFailure({
      code: "FORBIDDEN",
      reason: decision.allowed ? "MISSING_CONTEXT" : decision.reason,
    });
  }
  return actor;
}

function requireRepairAccess(actor: ConfigActor | undefined): ConfigActor {
  const decision = canRepairConfigDelivery(actor);
  if (!decision.allowed || actor === undefined) {
    throw new ForbiddenFailure({
      code: "FORBIDDEN",
      reason: decision.allowed ? "MISSING_CONTEXT" : decision.reason,
    });
  }
  return actor;
}

type NewestDelivery = { status: DeliveryResult["status"]; activeVersion: number; skippedAsStale: boolean };

function buildOutcome(result: ConfigMutationResult, delivery: NewestDelivery): ConfigCommandOutcome {
  return {
    status: delivery.status,
    activeVersion: delivery.activeVersion,
    previousVersion: result.previousVersion,
    resultingVersion: result.resultingVersion,
    sourceVersion: result.sourceVersion,
    replayed: result.replayed,
    skippedAsStale: delivery.skippedAsStale,
    envelope: result.envelope,
  };
}

/**
 * Delivers the active version when it is newer than the requested one. A lost public copy accepts any version, so
 * an older one would otherwise replace the settings that are active in Postgres.
 */
async function deliverNewest(deps: ServiceDeps, tenantId: TenantId, requested: PublishedSettingsEnvelope) {
  const active = await deps.database.withTenant(tenantId, (tx) => getActiveConfigEnvelope(tx, tenantId));
  const superseded = active !== undefined && active.settingsVersion > requested.settingsVersion;
  const newest = superseded ? active : requested;
  const delivery = await deps.publicCopy.deliver(newest);
  if (delivery.status !== "delivered") {
    return { status: delivery.status, activeVersion: newest.settingsVersion, skippedAsStale: false };
  }
  await deps.database.withTenant(tenantId, (tx) =>
    markConfigReceiptsDelivered(tx, tenantId, delivery.activeVersion),
  );
  return { ...delivery, skippedAsStale: superseded || delivery.skippedAsStale };
}

async function notifyCatalogPublished(deps: ServiceDeps): Promise<void> {
  if (deps.onCatalogPublished === undefined) return;
  try {
    await deps.onCatalogPublished();
  } catch (error) {
    deps.logger?.warn(
      { errCode: error instanceof Error ? error.name : "UNKNOWN_ERROR" },
      "Catalog reconciliation hook failed",
    );
  }
}

async function finalizeDelivery(
  deps: ServiceDeps,
  tenantId: TenantId,
  result: ConfigMutationResult,
  notifyCatalog = false,
): Promise<ConfigCommandOutcome> {
  const outcome = buildOutcome(result, await deliverNewest(deps, tenantId, result.envelope));
  if (notifyCatalog && !result.replayed) await notifyCatalogPublished(deps);
  return outcome;
}

async function runWithReconcile(
  deps: ServiceDeps,
  lookup: { tenantId: TenantId; operation: "publish" | "rollback"; idempotencyKey: string; requestHash: string },
  input: { expectedVersion: number } & ({ settings: ProductSettings } | { sourceVersion: number }),
  commit: () => Promise<ConfigMutationResult>,
): Promise<ConfigMutationResult> {
  const { tenantId } = lookup;
  const prepared = await deps.database.withTenant(tenantId, async (tx) => {
    const base = await prepareConfigMutation(tx, { ...lookup, expectedVersion: input.expectedVersion });
    if ("replay" in base) return base;
    const active = base.active ? await getConfigVersion(tx, tenantId, base.active) : undefined;
    const next =
      "settings" in input ? input.settings : (await getConfigVersion(tx, tenantId, input.sourceVersion))?.settings;
    if (!next) throw new NotFoundFailure({ code: "NOT_FOUND" });
    return { active: active?.settings ?? deps.initial, next };
  });
  if ("replay" in prepared) return prepared.replay;
  const { active, next } = prepared;
  // No transaction spans a provider request. The write rechecks the receipt and version under the same lock.
  const refusal = await checkCatalog(
    billingCatalogFor(active),
    billingCatalogFor(next),
    deps.billing,
    async () => {
      const prior = await deps.database.withTenant(tenantId, (tx) => previousBillingCatalogs(tx, tenantId));
      return [billingCatalogFor(deps.initial), ...prior];
    },
  );
  if (refusal) throw new CatalogRefusedError(refusal);
  try {
    return await commit();
  } catch (error) {
    if (!(error instanceof UnknownCommitOutcomeFailure)) throw error;
    const reconciled = await deps.database.withTenant(lookup.tenantId, (tx) => lookupConfigReceipt(tx, lookup));
    if (reconciled) return reconciled;
    throw error;
  }
}

async function executeReview(
  deps: ServiceDeps,
  actor: ConfigActor | undefined,
  raw: unknown,
  includeOffers: boolean,
) {
  const authorized = requireConfigAction(actor, "publish");
  const parsed = reviewRequestSchema.safeParse(raw);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["settings"] });
  requireRecommendedPlan(parsed.data.settings);
  const active = await deps.database.withTenant(authorized.tenantId, (tx) =>
    getActiveConfigEnvelope(tx, authorized.tenantId),
  );
  const billing = billingCatalogFor(parsed.data.settings);
  return {
    activeVersion: active?.settingsVersion ?? 0,
    currentSettings: active?.settings ?? null,
    candidate: { ...parsed.data.settings, billing },
    changedFields: changedSettingsFields(active?.settings, parsed.data.settings),
    ...(includeOffers && { notForSale: offersNotForSale(billing) }),
  };
}
async function executePublish(
  deps: ServiceDeps,
  actor: ConfigActor | undefined,
  raw: unknown,
  visibility: { extended: boolean; billing: boolean },
) {
  const authorized = requireConfigAction(actor, "publish");
  const parsed = publishRequestSchema.safeParse(raw);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["publish"] });
  const input = parsed.data;
  requireRecommendedPlan(input.settings);
  const requestHash = computeConfigRequestHash({
    operation: "publish",
    expectedVersion: input.expectedVersion,
    settings: input.settings,
    reason: input.reason ?? null,
  });
  const command = { tenantId: authorized.tenantId, actorId: authorized.userId, ...input };
  const committed = await runWithReconcile(
    deps,
    { tenantId: authorized.tenantId, operation: "publish", idempotencyKey: input.idempotencyKey, requestHash },
    input,
    () =>
      deps.database.withTenant(authorized.tenantId, (tx) =>
        publishConfigVersion(tx, command, (active, next) => {
          const current = active ?? deps.initial;
          requireVisibleLabels(current?.uiLabels, visibility.extended);
          requireVisibleBilling(current, visibility.billing);
          return retainsBillingKeys(current, next);
        }),
      ),
  );
  return finalizeDelivery(deps, authorized.tenantId, committed, true);
}
async function executeRollback(deps: ServiceDeps, actor: ConfigActor | undefined, raw: unknown) {
  const authorized = requireConfigAction(actor, "rollback");
  const parsed = rollbackRequestSchema.safeParse(raw);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["rollback"] });
  const input = parsed.data;
  const requestHash = computeConfigRequestHash({
    operation: "rollback",
    expectedVersion: input.expectedVersion,
    sourceVersion: input.sourceVersion,
    reason: input.reason,
  });
  const command = { tenantId: authorized.tenantId, actorId: authorized.userId, ...input };
  const committed = await runWithReconcile(
    deps,
    { tenantId: authorized.tenantId, operation: "rollback", idempotencyKey: input.idempotencyKey, requestHash },
    input,
    () =>
      deps.database.withTenant(authorized.tenantId, (tx) =>
        rollbackConfigVersion(tx, command, retainsBillingKeys),
      ),
  );
  return finalizeDelivery(deps, authorized.tenantId, committed, true);
}

async function executeRepair(deps: ServiceDeps, actor: ConfigActor | undefined, raw: unknown = {}) {
  const authorized = requireRepairAccess(actor);
  const parsed = repairDeliveryRequestSchema.safeParse(raw);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["targetVersion"] });
  const target = parsed.data.targetVersion;
  const envelope = await deps.database.withTenant(authorized.tenantId, (tx) =>
    target === undefined
      ? getActiveConfigEnvelope(tx, authorized.tenantId)
      : getConfigVersion(tx, authorized.tenantId, target),
  );
  if (!envelope) throw new NotFoundFailure({ code: "NOT_FOUND" });
  const delivery = await deliverNewest(deps, authorized.tenantId, envelope);
  return {
    status: delivery.status,
    targetVersion: envelope.settingsVersion,
    activeVersion: delivery.status === "delivered" ? delivery.activeVersion : undefined,
    skippedAsStale: delivery.skippedAsStale,
  };
}

export function createRuntimeSettingsService(deps: ServiceDeps) {
  return {
    async getHistory(actor: ConfigActor | undefined, includeDefaults = false) {
      const authorized = requireConfigAction(actor, "history");
      const history = await deps.database.withTenant(authorized.tenantId, (tx) =>
        listConfigHistory(tx, authorized.tenantId),
      );
      const seed = history.activeVersion === 0 ? deps.initial : undefined;
      return includeDefaults ? { ...history, billingDefaults: billingCatalogFor(seed) } : history;
    },
    review: (actor: ConfigActor | undefined, raw: unknown, includeOffers = false) =>
      executeReview(deps, actor, raw, includeOffers),
    publish: (actor: ConfigActor | undefined, raw: unknown, visibility = { extended: false, billing: true }) =>
      executePublish(deps, actor, raw, visibility),
    rollback: (actor: ConfigActor | undefined, raw: unknown) => executeRollback(deps, actor, raw),
    repairDelivery: (actor: ConfigActor | undefined, raw: unknown = {}) => executeRepair(deps, actor, raw),
    resolveVersion(tenantId: TenantId, pinnedVersion?: number) {
      return deps.database.withTenant(tenantId, (tx) =>
        pinnedVersion === undefined
          ? getActiveConfigEnvelope(tx, tenantId)
          : getConfigVersion(tx, tenantId, pinnedVersion),
      );
    },
  };
}

export type RuntimeSettingsService = ReturnType<typeof createRuntimeSettingsService>;
