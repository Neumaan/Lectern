import type { ActorContext, ArtifactTarget, ShareGrant } from "@acme/authz";
import { ForbiddenFailure, NotFoundFailure, ValidationFailure } from "@acme/errors";
import { artifactIdSchema, userIdSchema, type ArtifactId, type TenantId, type UserId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { z } from "zod";
import {
  evaluateObjectAccess,
  type ObjectAction,
  type ObjectCatalog,
  type ObjectStore,
  type SignedAccess,
  type StoredObject,
} from "./access.ts";
import { allocateObjectKey, type ObjectClass, type ObjectKey } from "./keys.ts";
import {
  assertWithinQuota,
  effectiveSignedLifetime,
  isTemporaryCopyExpired,
  measureTenantBytes,
  SourceRequiredFailure,
  type StorageQuota,
  type TenantByteUsage,
} from "./lifecycle.ts";

export const MAX_SIGNED_URL_LIFETIME_MS = 86_400_000;
const signedLifetimeSchema = z.number().int().positive().max(MAX_SIGNED_URL_LIFETIME_MS);
const sizeBytesSchema = z.number().int().nonnegative();
const timestampSchema = z.number();

export type GuestContext = {
  grant?: ShareGrant | undefined;
  target?: ArtifactTarget | undefined;
};

export type StorageServiceOptions = {
  store: ObjectStore;
  catalog: ObjectCatalog;
  clock?: () => number;
  idGenerator?: () => string;
  resolveGuestContext?: (artifactId: ArtifactId) => Promise<GuestContext | undefined>;
  maxSignedUrlLifetimeMs?: number;
  quota?: StorageQuota;
  logger?: ReturnType<typeof createLogger>;
};

export type AllocateObjectInput = {
  tenantId: TenantId;
  ownerId: UserId;
  class: ObjectClass;
  sizeBytes: number;
  artifactId?: ArtifactId;
  nowMs?: number;
};

export type AccessUrlInput = {
  actor?: ActorContext | undefined;
  key: ObjectKey;
  action: ObjectAction;
  expiresInMs: number;
  nowMs?: number;
  sizeBytes?: number;
};

export type StorageService = {
  allocateObject(input: AllocateObjectInput): Promise<StoredObject>;
  issueReadUrl(input: Omit<AccessUrlInput, "action">): Promise<SignedAccess>;
  issueWriteUrl(input: Omit<AccessUrlInput, "action">): Promise<SignedAccess>;
  deleteObject(input: { actor?: ActorContext | undefined; key: ObjectKey; nowMs?: number }): Promise<void>;
  createProcessingCopy(input: {
    actor?: ActorContext | undefined;
    originalKey: ObjectKey;
    nowMs?: number;
  }): Promise<StoredObject>;
  expireTemporaryCopies(nowMs?: number): Promise<readonly ObjectKey[]>;
  measureTenantBytes(tenantId: TenantId): Promise<TenantByteUsage>;
};

type ResolvedRuntime = {
  store: ObjectStore;
  catalog: ObjectCatalog;
  clock: () => number;
  idGenerator: () => string;
  resolveGuestContext: StorageServiceOptions["resolveGuestContext"];
  maxLifetime: number;
  quota: StorageQuota | undefined;
  logger: ReturnType<typeof createLogger>;
};

function defaultIdGenerator(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

function validateSizeBytes(value: number): number {
  const result = sizeBytesSchema.safeParse(value);
  if (!result.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["sizeBytes"] });
  }
  return result.data;
}

function checkLifetime(expiresInMs: number, maxLifetime: number): void {
  const result = signedLifetimeSchema.safeParse(expiresInMs);
  if (!result.success || result.data > maxLifetime) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["expiresInMs"] });
  }
}

async function resolveObject(catalog: ObjectCatalog, key: ObjectKey): Promise<StoredObject> {
  const record = await catalog.get(key);
  if (!record) throw new NotFoundFailure({ code: "NOT_FOUND" });
  return record;
}

async function loadGuestContext(
  runtime: ResolvedRuntime,
  actor: ActorContext | undefined,
  object: StoredObject,
): Promise<GuestContext | undefined> {
  if (actor?.kind !== "guest" || object.artifactId === undefined) return undefined;
  return runtime.resolveGuestContext?.(object.artifactId);
}

async function authorizeObject(
  runtime: ResolvedRuntime,
  input: Omit<AccessUrlInput, "expiresInMs">,
  nowMs: number,
): Promise<StoredObject> {
  const object = await resolveObject(runtime.catalog, input.key);
  const guestContext = await loadGuestContext(runtime, input.actor, object);
  const actor: ActorContext | undefined =
    input.actor?.kind === "guest"
      ? { kind: "guest", ...(guestContext?.grant === undefined ? {} : { grant: guestContext.grant }) }
      : input.actor;
  evaluateObjectAccess({ actor, object, action: input.action, target: guestContext?.target, nowMs });
  return object;
}

function validateAllocationFields(input: AllocateObjectInput, createdAtMs: number): void {
  if (!userIdSchema.safeParse(input.ownerId).success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["ownerId"] });
  }
  if (input.artifactId !== undefined && !artifactIdSchema.safeParse(input.artifactId).success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["artifactId"] });
  }
  if (!timestampSchema.safeParse(createdAtMs).success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["nowMs"] });
  }
}

async function allocateStoredObject(runtime: ResolvedRuntime, input: AllocateObjectInput): Promise<StoredObject> {
  const sizeBytes = validateSizeBytes(input.sizeBytes);
  const createdAtMs = input.nowMs ?? runtime.clock();
  validateAllocationFields(input, createdAtMs);
  const usage = measureTenantBytes(await runtime.catalog.list(input.tenantId), input.tenantId);
  assertWithinQuota(usage, input.class, sizeBytes, runtime.quota);
  const key = allocateObjectKey(input.tenantId, input.class, runtime.idGenerator);
  const record: StoredObject = {
    key,
    tenantId: input.tenantId,
    ownerId: input.ownerId,
    class: input.class,
    ...(input.artifactId === undefined ? {} : { artifactId: input.artifactId }),
    sizeBytes,
    createdAtMs,
  };
  await runtime.catalog.put(record);
  return record;
}

async function deletePhysically(runtime: ResolvedRuntime, key: ObjectKey, nowMs: number): Promise<void> {
  await runtime.catalog.markDeleted(key, nowMs);
  await runtime.store.delete(key);
  await runtime.catalog.markPhysicallyDeleted(key, nowMs);
}

function sourceRequired(): never {
  throw new SourceRequiredFailure({
    code: "SOURCE_REQUIRED",
    message: "The original source is unavailable. Supply the source again.",
  });
}

async function copyForProcessing(
  runtime: ResolvedRuntime,
  input: { actor?: ActorContext | undefined; originalKey: ObjectKey; nowMs?: number },
): Promise<StoredObject> {
  if (input.actor?.kind !== "owner") {
    throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "GRANT_PERMISSION_DENIED" });
  }
  const nowMs = input.nowMs ?? runtime.clock();
  let original: StoredObject;
  try {
    original = await authorizeObject(
      runtime,
      { actor: input.actor, key: input.originalKey, action: "read" },
      nowMs,
    );
  } catch (error) {
    if (error instanceof ForbiddenFailure || error instanceof NotFoundFailure) sourceRequired();
    throw error;
  }
  if (original.class !== "private-original") sourceRequired();
  return allocateStoredObject(runtime, {
    tenantId: original.tenantId,
    ownerId: original.ownerId,
    class: "temporary-processing",
    sizeBytes: original.sizeBytes,
    ...(original.artifactId === undefined ? {} : { artifactId: original.artifactId }),
    nowMs,
  });
}

async function sweepExpiredTemporaryCopies(
  runtime: ResolvedRuntime,
  nowMs: number,
): Promise<readonly ObjectKey[]> {
  const expired = (await runtime.catalog.listAll()).filter((record) => isTemporaryCopyExpired(record, nowMs));
  const keys: ObjectKey[] = [];
  for (const record of expired) {
    try {
      await deletePhysically(runtime, record.key, nowMs);
      keys.push(record.key);
    } catch (error) {
      runtime.logger.error(
        { key: record.key, errCode: error instanceof Error ? error.name : "DELETE_FAILED" },
        "Temporary copy physical deletion failed; leaving eligible for retry",
      );
    }
  }
  return keys;
}

async function authorizeLiveObject(
  runtime: ResolvedRuntime,
  input: Omit<AccessUrlInput, "action">,
  action: ObjectAction,
): Promise<{ object: StoredObject; nowMs: number }> {
  checkLifetime(input.expiresInMs, runtime.maxLifetime);
  const nowMs = input.nowMs ?? runtime.clock();
  const object = await authorizeObject(runtime, { ...input, action }, nowMs);
  if (isTemporaryCopyExpired(object, nowMs)) throw new NotFoundFailure({ code: "NOT_FOUND" });
  return { object, nowMs };
}

async function issueReadSignedUrl(
  runtime: ResolvedRuntime,
  input: Omit<AccessUrlInput, "action">,
): Promise<SignedAccess> {
  const { object, nowMs } = await authorizeLiveObject(runtime, input, "read");
  return runtime.store.signRead(input.key, effectiveSignedLifetime(object, input.expiresInMs, nowMs));
}

async function issueWriteSignedUrl(
  runtime: ResolvedRuntime,
  input: Omit<AccessUrlInput, "action">,
): Promise<SignedAccess> {
  const { object, nowMs } = await authorizeLiveObject(runtime, input, "write");
  if ((await runtime.store.head(object.key)) !== undefined) {
    throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "OBJECT_IMMUTABLE" });
  }
  const sizeBytes = validateSizeBytes(input.sizeBytes ?? object.sizeBytes);
  const usage = measureTenantBytes(await runtime.catalog.list(object.tenantId), object.tenantId, object.key);
  assertWithinQuota(usage, object.class, sizeBytes, runtime.quota);
  if (sizeBytes !== object.sizeBytes) {
    await runtime.catalog.put({ ...object, sizeBytes });
  }
  return runtime.store.signWrite(input.key, effectiveSignedLifetime(object, input.expiresInMs, nowMs));
}

export function createStorageService(options: StorageServiceOptions): StorageService {
  const runtime: ResolvedRuntime = {
    store: options.store,
    catalog: options.catalog,
    clock: options.clock ?? Date.now,
    idGenerator: options.idGenerator ?? defaultIdGenerator,
    resolveGuestContext: options.resolveGuestContext,
    maxLifetime: options.maxSignedUrlLifetimeMs ?? MAX_SIGNED_URL_LIFETIME_MS,
    quota: options.quota,
    logger: options.logger ?? createLogger(),
  };
  return {
    allocateObject: (input) => allocateStoredObject(runtime, input),
    issueReadUrl: (input) => issueReadSignedUrl(runtime, input),
    issueWriteUrl: (input) => issueWriteSignedUrl(runtime, input),
    async deleteObject(input) {
      const nowMs = input.nowMs ?? runtime.clock();
      const object = await authorizeObject(runtime, { ...input, action: "delete" }, nowMs);
      await deletePhysically(runtime, object.key, nowMs);
    },
    createProcessingCopy: (input) => copyForProcessing(runtime, input),
    expireTemporaryCopies: (nowMs = runtime.clock()) => sweepExpiredTemporaryCopies(runtime, nowMs),
    async measureTenantBytes(tenantId) {
      return measureTenantBytes(await runtime.catalog.list(tenantId), tenantId);
    },
  };
}
