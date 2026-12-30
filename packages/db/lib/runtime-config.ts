import {
  SETTINGS_SCHEMA_VERSION,
  auditReasonSchema,
  configIdempotencyKeySchema,
  productSettingsSchema,
  type ProductSettings,
  type PublishedSettingsEnvelope,
} from "@acme/config";
import { NotFoundFailure, ValidationFailure } from "@acme/errors";
import { userIdSchema, type TenantId, type UserId } from "@acme/ids";
import type { TenantTransaction } from "./database.ts";
import { ConfigConflictFailure, StaleWriteFailure } from "./errors.ts";
import {
  assertTenantContext,
  computeConfigRequestHash,
  readActiveVersion,
  receiptRowSchema,
  toEnvelope,
  versionRowSchema,
  type CommitConfigInput,
  type ConfigMutationResult,
  type ConfigOperation,
} from "./runtime-config-store.ts";

export {
  computeConfigRequestHash,
  listConfigHistory,
  markConfigReceiptsDelivered,
  type ConfigAuditRecord,
  type ConfigMutationResult,
  type ConfigOperation,
  type ConfigVersionRecord,
  type DeliveryStatus,
} from "./runtime-config-store.ts";

export type PublishConfigInput = {
  readonly tenantId: TenantId;
  readonly actorId: UserId;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly settings: PublishedSettingsEnvelope["settings"];
  readonly reason?: string | undefined;
};

export type RollbackConfigInput = {
  readonly tenantId: TenantId;
  readonly actorId: UserId;
  readonly expectedVersion: number;
  readonly sourceVersion: number;
  readonly idempotencyKey: string;
  readonly reason: string;
};

export async function getConfigVersion(tx: TenantTransaction, tenantId: TenantId, version: number) {
  const tenant = await assertTenantContext(tx, tenantId);
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["version"] });
  }
  const row = (
    await tx.execute(
      "SELECT version, schema_version, payload, actor_id, source_version, reason, published_at FROM app.config_versions WHERE tenant_id = $1 AND version = $2",
      [tenant, version],
    )
  )[0];
  return row === undefined ? undefined : toEnvelope(versionRowSchema.parse(row));
}

export async function getActiveConfigEnvelope(tx: TenantTransaction, tenantId: TenantId) {
  const tenant = await assertTenantContext(tx, tenantId);
  const activeVersion = await readActiveVersion(tx, tenant);
  return activeVersion === 0 ? undefined : getConfigVersion(tx, tenant, activeVersion);
}

export async function lookupConfigReceipt(
  tx: TenantTransaction,
  input: { tenantId: TenantId; operation: ConfigOperation; idempotencyKey: string; requestHash: string },
): Promise<ConfigMutationResult | undefined> {
  const tenant = await assertTenantContext(tx, input.tenantId);
  const row = (
    await tx.execute(
      "SELECT request_hash, previous_version, resulting_version, source_version, delivery_status FROM app.config_receipts WHERE tenant_id = $1 AND operation = $2 AND idempotency_key = $3",
      [tenant, input.operation, input.idempotencyKey],
    )
  )[0];
  if (row === undefined) return undefined;
  const receipt = receiptRowSchema.parse(row);
  if (receipt.request_hash !== input.requestHash) {
    throw new ConfigConflictFailure({ code: "CONFLICT", reason: "IDEMPOTENCY_KEY_REUSED" });
  }
  const envelope = await getConfigVersion(tx, tenant, receipt.resulting_version);
  if (!envelope) throw new NotFoundFailure({ code: "NOT_FOUND" });
  return {
    envelope,
    previousVersion: receipt.previous_version,
    resultingVersion: receipt.resulting_version,
    sourceVersion: receipt.source_version,
    replayed: true,
    deliveryStatus: receipt.delivery_status,
  };
}

async function insertVersionAndState(tx: TenantTransaction, input: CommitConfigInput) {
  const inserted = (
    await tx.execute(
      "INSERT INTO app.config_versions (tenant_id, version, schema_version, payload, actor_id, source_version, reason) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7) RETURNING version, schema_version, payload, actor_id, source_version, reason, published_at",
      [
        input.tenantId,
        input.resultingVersion,
        SETTINGS_SCHEMA_VERSION,
        JSON.stringify(input.settings),
        input.actorId,
        input.sourceVersion,
        input.reason,
      ],
    )
  )[0];
  await tx.execute(
    "INSERT INTO app.config_state (tenant_id, active_version, updated_at) VALUES ($1, $2, now()) ON CONFLICT (tenant_id) DO UPDATE SET active_version = EXCLUDED.active_version, updated_at = now()",
    [input.tenantId, input.resultingVersion],
  );
  return inserted;
}

async function insertAuditAndReceipt(tx: TenantTransaction, input: CommitConfigInput): Promise<void> {
  const baseValues = [input.tenantId, input.previousVersion, input.resultingVersion, input.sourceVersion];
  await tx.execute(
    "INSERT INTO app.config_audit (tenant_id, previous_version, resulting_version, source_version, action, actor_id, reason) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [...baseValues, input.operation, input.actorId, input.reason],
  );
  await tx.execute(
    "INSERT INTO app.config_receipts (tenant_id, previous_version, resulting_version, source_version, operation, idempotency_key, request_hash, delivery_status) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')",
    [...baseValues, input.operation, input.idempotencyKey, input.requestHash],
  );
}

type BillingCheck = (current: ProductSettings | undefined, next: ProductSettings) => boolean;
async function commitConfigMutation(
  tx: TenantTransaction,
  check: BillingCheck,
  input: CommitConfigInput,
): Promise<ConfigMutationResult> {
  const version = input.previousVersion;
  const active = version === null ? undefined : await getConfigVersion(tx, input.tenantId, version);
  if (version !== null && !active) throw new NotFoundFailure({ code: "NOT_FOUND" });
  if (!check(active?.settings, input.settings))
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["billing"] });
  const inserted = await insertVersionAndState(tx, input);
  await insertAuditAndReceipt(tx, input);
  return {
    envelope: toEnvelope(versionRowSchema.parse(inserted)),
    previousVersion: input.previousVersion,
    resultingVersion: input.resultingVersion,
    sourceVersion: input.sourceVersion,
    replayed: false,
    deliveryStatus: "pending",
  };
}

function validateMutationBase(input: { actorId: UserId; expectedVersion: number; idempotencyKey: string }) {
  const actor = userIdSchema.safeParse(input.actorId);
  const key = configIdempotencyKeySchema.safeParse(input.idempotencyKey);
  if (
    !actor.success ||
    !key.success ||
    !Number.isSafeInteger(input.expectedVersion) ||
    input.expectedVersion < 0
  ) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["actorId", "idempotencyKey", "expectedVersion"],
    });
  }
  return { actorId: actor.data, idempotencyKey: key.data };
}

export async function previousBillingCatalogs(tx: TenantTransaction, tenantId: TenantId) {
  const tenant = await assertTenantContext(tx, tenantId);
  const rows = await tx.execute(
    "SELECT DISTINCT payload->'billing' AS billing FROM app.config_versions WHERE tenant_id = $1 AND payload ? 'billing'",
    [tenant],
  );
  return rows.map((row) => productSettingsSchema.shape.billing.unwrap().parse(row["billing"]));
}

export async function prepareConfigMutation(
  tx: TenantTransaction,
  input: {
    tenantId: TenantId;
    operation: ConfigOperation;
    idempotencyKey: string;
    requestHash: string;
    expectedVersion: number;
  },
): Promise<{ replay: ConfigMutationResult } | { active: number }> {
  await assertTenantContext(tx, input.tenantId);
  await tx.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`config:${input.tenantId}`]);
  const replay = await lookupConfigReceipt(tx, input);
  if (replay) return { replay };
  const active = await readActiveVersion(tx, input.tenantId, true);
  if (active !== input.expectedVersion) {
    throw new StaleWriteFailure({ code: "STALE_WRITE", expectedVersion: input.expectedVersion });
  }
  return { active };
}

export async function publishConfigVersion(
  tx: TenantTransaction,
  input: PublishConfigInput,
  check: BillingCheck,
): Promise<ConfigMutationResult> {
  const tenantId = await assertTenantContext(tx, input.tenantId);
  const base = validateMutationBase(input);
  const settings = productSettingsSchema.safeParse(input.settings);
  const reason = input.reason === undefined ? null : auditReasonSchema.safeParse(input.reason);
  if (!settings.success || (reason !== null && !reason.success)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["settings", "reason"] });
  }
  const normalizedReason = reason === null ? null : reason.data;
  const requestHash = computeConfigRequestHash({
    operation: "publish",
    expectedVersion: input.expectedVersion,
    settings: settings.data,
    reason: normalizedReason,
  });
  const prep = await prepareConfigMutation(tx, {
    tenantId,
    operation: "publish",
    ...base,
    requestHash,
    expectedVersion: input.expectedVersion,
  });
  if ("replay" in prep) return prep.replay;
  return commitConfigMutation(tx, check, {
    tenantId,
    operation: "publish",
    requestHash,
    previousVersion: prep.active === 0 ? null : prep.active,
    resultingVersion: prep.active + 1,
    sourceVersion: null,
    reason: normalizedReason,
    settings: settings.data,
    ...base,
  });
}

export async function rollbackConfigVersion(
  tx: TenantTransaction,
  input: RollbackConfigInput,
  check: BillingCheck,
): Promise<ConfigMutationResult> {
  const tenantId = await assertTenantContext(tx, input.tenantId);
  const base = validateMutationBase(input);
  const reason = auditReasonSchema.safeParse(input.reason);
  if (!reason.success || !Number.isSafeInteger(input.sourceVersion) || input.sourceVersion < 1) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["reason", "sourceVersion"] });
  }
  const requestHash = computeConfigRequestHash({
    operation: "rollback",
    expectedVersion: input.expectedVersion,
    sourceVersion: input.sourceVersion,
    reason: reason.data,
  });
  const prep = await prepareConfigMutation(tx, {
    tenantId,
    operation: "rollback",
    ...base,
    requestHash,
    expectedVersion: input.expectedVersion,
  });
  if ("replay" in prep) return prep.replay;
  const source = await getConfigVersion(tx, tenantId, input.sourceVersion);
  if (!source) throw new NotFoundFailure({ code: "NOT_FOUND" });
  return commitConfigMutation(tx, check, {
    tenantId,
    operation: "rollback",
    requestHash,
    previousVersion: prep.active === 0 ? null : prep.active,
    resultingVersion: prep.active + 1,
    sourceVersion: input.sourceVersion,
    reason: reason.data,
    settings: source.settings,
    ...base,
  });
}
