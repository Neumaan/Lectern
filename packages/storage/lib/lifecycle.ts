import { ForbiddenFailure, TaggedError } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { isDurableObjectClass, type ObjectClass, type ObjectKey } from "./keys.ts";
import type { StoredObject } from "./access.ts";

/** The caller renders `copy.sourceUnavailableMessage`; the failure carries only its code. */
export class SourceRequiredFailure extends TaggedError("SourceRequiredFailure")<{
  readonly code: "SOURCE_REQUIRED";
}> {}

/** The `storage` limits. Read on every operation, because a published settings version can change the TTL. */
export type StorageLimits = {
  readonly temporaryCopyTtlMs: number;
  readonly maxSignedUrlLifetimeMs: number;
};

export type StorageQuota = {
  readonly durableBytesCap: number;
  readonly temporaryBytesCap: number;
};

export type TenantByteUsage = {
  durableBytes: number;
  temporaryBytes: number;
};

export function isTemporaryCopyExpired(record: StoredObject, nowMs: number, ttlMs: number): boolean {
  if (record.physicallyDeletedAtMs !== undefined || record.class !== "temporary-processing") return false;
  return nowMs >= record.createdAtMs + ttlMs;
}

export function effectiveSignedLifetime(
  record: StoredObject,
  expiresInMs: number,
  nowMs: number,
  ttlMs: number,
): number {
  if (record.class !== "temporary-processing") return expiresInMs;
  return Math.min(expiresInMs, record.createdAtMs + ttlMs - nowMs);
}

export function measureTenantBytes(
  records: readonly StoredObject[],
  tenantId: TenantId,
  excludeKey?: ObjectKey,
): TenantByteUsage {
  const counted = new Set<string>();
  let durableBytes = 0;
  let temporaryBytes = 0;
  for (const record of records) {
    if (
      record.tenantId !== tenantId ||
      record.physicallyDeletedAtMs !== undefined ||
      record.key === excludeKey ||
      counted.has(record.key)
    ) {
      continue;
    }
    counted.add(record.key);
    if (isDurableObjectClass(record.class)) durableBytes += record.sizeBytes;
    else temporaryBytes += record.sizeBytes;
  }
  return { durableBytes, temporaryBytes };
}

export function assertWithinQuota(
  usage: TenantByteUsage,
  objectClass: ObjectClass,
  sizeBytes: number,
  quota: StorageQuota | undefined,
): void {
  if (quota === undefined) return;
  if (isDurableObjectClass(objectClass)) {
    if (usage.durableBytes + sizeBytes > quota.durableBytesCap) {
      throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "STORAGE_QUOTA_EXCEEDED" });
    }
    return;
  }
  if (usage.temporaryBytes + sizeBytes > quota.temporaryBytesCap) {
    throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "TEMPORARY_QUOTA_EXCEEDED" });
  }
}
