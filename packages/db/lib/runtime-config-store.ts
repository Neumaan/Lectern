import { createHash } from "node:crypto";
import { SETTINGS_SCHEMA_VERSION, productSettingsSchema, type PublishedSettingsEnvelope } from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, userIdSchema, type TenantId, type UserId } from "@acme/ids";
import { z } from "zod";
import type { TenantTransaction } from "./database.ts";

export type ConfigOperation = "publish" | "rollback";
export type DeliveryStatus = "pending" | "delivered";

export type ConfigMutationResult = {
  readonly envelope: PublishedSettingsEnvelope;
  readonly previousVersion: number | null;
  readonly resultingVersion: number;
  readonly sourceVersion: number | null;
  readonly replayed: boolean;
  readonly deliveryStatus: DeliveryStatus;
};

export type ConfigVersionRecord = {
  readonly version: number;
  readonly schemaVersion: number;
  readonly settings: PublishedSettingsEnvelope["settings"];
  readonly actorId: UserId;
  readonly sourceVersion: number | null;
  readonly reason: string | null;
  readonly publishedAt: string;
};

export type ConfigAuditRecord = {
  readonly id: string;
  readonly action: ConfigOperation;
  readonly actorId: UserId;
  readonly previousVersion: number | null;
  readonly resultingVersion: number;
  readonly sourceVersion: number | null;
  readonly reason: string | null;
  readonly createdAt: string;
};

export const idempotencyKeySchema = z.string().trim().min(1).max(128);
export const configReasonSchema = z.string().trim().min(1).max(500);

const isoTimestampSchema = z.union([z.date().transform((date) => date.toISOString()), z.iso.datetime()]);

export const receiptRowSchema = z.object({
  request_hash: z.string().length(64),
  previous_version: z.coerce.number().int().positive().nullable(),
  resulting_version: z.coerce.number().int().positive(),
  source_version: z.coerce.number().int().positive().nullable(),
  delivery_status: z.enum(["pending", "delivered"]),
});

export const versionRowSchema = z.object({
  version: z.coerce.number().int().positive(),
  schema_version: z.coerce.number().int().positive(),
  payload: z.unknown(),
  actor_id: userIdSchema,
  source_version: z.coerce.number().int().positive().nullable(),
  reason: z.string().nullable(),
  published_at: isoTimestampSchema,
});

export const auditRowSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["publish", "rollback"]),
  actor_id: userIdSchema,
  previous_version: z.coerce.number().int().positive().nullable(),
  resulting_version: z.coerce.number().int().positive(),
  source_version: z.coerce.number().int().positive().nullable(),
  reason: z.string().nullable(),
  created_at: isoTimestampSchema,
});

const activeRowSchema = z.object({
  active_version: z.coerce.number().int().positive(),
});

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries.map(([key, item]) => [key, canonicalize(item)]));
}

export function computeConfigRequestHash(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

export async function assertTenantContext(tx: TenantTransaction, tenantId: TenantId): Promise<TenantId> {
  const parsed = tenantIdSchema.safeParse(tenantId);
  if (!parsed.success || parsed.data !== (await tx.currentTenantId())) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["tenantId"] });
  }
  return parsed.data;
}

export function toEnvelope(row: z.infer<typeof versionRowSchema>): PublishedSettingsEnvelope {
  if (row.schema_version !== SETTINGS_SCHEMA_VERSION) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["schemaVersion"] });
  }
  const parsedSettings = productSettingsSchema.safeParse(row.payload);
  if (!parsedSettings.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["payload"] });
  }
  return {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: row.version,
    settings: parsedSettings.data,
    publishedAt: row.published_at,
  };
}

export function toVersionRecord(row: z.infer<typeof versionRowSchema>): ConfigVersionRecord {
  const envelope = toEnvelope(row);
  return {
    version: row.version,
    schemaVersion: row.schema_version,
    settings: envelope.settings,
    actorId: row.actor_id,
    sourceVersion: row.source_version,
    reason: row.reason,
    publishedAt: row.published_at,
  };
}

export function toAuditRecord(row: z.infer<typeof auditRowSchema>): ConfigAuditRecord {
  return {
    id: row.id,
    action: row.action,
    actorId: row.actor_id,
    previousVersion: row.previous_version,
    resultingVersion: row.resulting_version,
    sourceVersion: row.source_version,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export async function readActiveVersion(tx: TenantTransaction, tenantId: TenantId, lock = false): Promise<number> {
  const lockSql = lock ? " FOR UPDATE" : "";
  const row = (
    await tx.execute(`SELECT active_version FROM app.config_state WHERE tenant_id = $1${lockSql}`, [tenantId])
  )[0];
  return row === undefined ? 0 : activeRowSchema.parse(row).active_version;
}

export async function markConfigReceiptsDelivered(
  tx: TenantTransaction,
  tenantId: TenantId,
  deliveredUpToVersion: number,
) {
  const tenant = await assertTenantContext(tx, tenantId);
  await tx.execute(
    "UPDATE app.config_receipts SET delivery_status = 'delivered' WHERE tenant_id = $1 AND resulting_version <= $2 AND delivery_status = 'pending'",
    [tenant, deliveredUpToVersion],
  );
}

export async function listConfigHistory(
  tx: TenantTransaction,
  tenantId: TenantId,
): Promise<{
  readonly activeVersion: number;
  readonly versions: readonly ConfigVersionRecord[];
  readonly audit: readonly ConfigAuditRecord[];
}> {
  const tenant = await assertTenantContext(tx, tenantId);
  const activeVersion = await readActiveVersion(tx, tenant);
  const versions = await tx.execute(
    "SELECT version, schema_version, payload, actor_id, source_version, reason, published_at FROM app.config_versions WHERE tenant_id = $1 ORDER BY version DESC",
    [tenant],
  );
  const audit = await tx.execute(
    "SELECT id, action, actor_id, previous_version, resulting_version, source_version, reason, created_at FROM app.config_audit WHERE tenant_id = $1 ORDER BY resulting_version DESC, created_at DESC",
    [tenant],
  );
  return {
    activeVersion,
    versions: versions.map((row) => toVersionRecord(versionRowSchema.parse(row))),
    audit: audit.map((row) => toAuditRecord(auditRowSchema.parse(row))),
  };
}

export type CommitConfigInput = {
  readonly tenantId: TenantId;
  readonly actorId: UserId;
  readonly operation: ConfigOperation;
  readonly idempotencyKey: string;
  readonly requestHash: string;
  readonly previousVersion: number | null;
  readonly resultingVersion: number;
  readonly sourceVersion: number | null;
  readonly reason: string | null;
  readonly settings: PublishedSettingsEnvelope["settings"];
};
