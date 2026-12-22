import { evaluateArtifactAccess, type ActorContext, type ArtifactTarget, type DenialReason } from "@acme/authz";
import { ForbiddenFailure, NotFoundFailure } from "@acme/errors";
import type { ArtifactId, TenantId, UserId } from "@acme/ids";
import type { ObjectClass, ObjectKey } from "./keys.ts";

export type StoredObject = {
  key: ObjectKey;
  tenantId: TenantId;
  ownerId: UserId;
  class: ObjectClass;
  artifactId?: ArtifactId;
  sizeBytes: number;
  createdAtMs: number;
  deletedAtMs?: number;
  physicallyDeletedAtMs?: number;
};

export type ObjectAction = "read" | "write" | "delete";

export type ObjectDenialReason =
  | DenialReason
  | "MISSING_CONTEXT"
  | "GRANT_PERMISSION_DENIED"
  | "GRANT_REQUIRED"
  | "TENANT_MISMATCH"
  | "NOT_OWNER"
  | "ENTITLEMENT_EXPIRED"
  | "OBJECT_IMMUTABLE";

export type ObjectAccessInput = {
  actor?: ActorContext | undefined;
  object: StoredObject;
  action: ObjectAction;
  target?: ArtifactTarget | undefined;
  nowMs: number;
};

function deny(reason: ObjectDenialReason): never {
  throw new ForbiddenFailure({ code: "FORBIDDEN", reason });
}

function assertGuestTargetMatch(object: StoredObject, target: ArtifactTarget): void {
  if (object.tenantId !== target.tenantId) deny("TENANT_MISMATCH");
  if (object.artifactId !== target.id) deny("GRANT_REQUIRED");
}

function evaluateGuestAccess(actor: Extract<ActorContext, { kind: "guest" }>, input: ObjectAccessInput): void {
  const isGuestClass = input.object.class === "published-snapshot" || input.object.class === "export";
  if (input.action !== "read" || !isGuestClass) deny("GRANT_PERMISSION_DENIED");
  if (!input.target || !actor.grant) deny("GRANT_REQUIRED");
  assertGuestTargetMatch(input.object, input.target);
  const decision = evaluateArtifactAccess({
    actor,
    target: input.target,
    action: input.object.class === "export" ? "download" : "view",
    nowMs: input.nowMs,
  });
  if (!decision.allowed) deny(decision.reason);
}

function evaluateOwnerAccess(
  actor: Extract<ActorContext, { kind: "owner" }>,
  object: StoredObject,
  action: ObjectAction,
): void {
  if (actor.tenantId !== object.tenantId) deny("TENANT_MISMATCH");
  if (actor.userId !== object.ownerId) deny("NOT_OWNER");
  if (actor.entitlement === "active") return;
  if (action !== "read" && action !== "delete") deny("ENTITLEMENT_EXPIRED");
}

export function evaluateObjectAccess(input: ObjectAccessInput): void {
  if (!input.actor || !Number.isFinite(input.nowMs)) deny("MISSING_CONTEXT");
  if (input.object.deletedAtMs !== undefined || input.object.physicallyDeletedAtMs !== undefined) {
    throw new NotFoundFailure({ code: "NOT_FOUND" });
  }
  if (input.actor.kind === "guest") {
    evaluateGuestAccess(input.actor, input);
    return;
  }
  evaluateOwnerAccess(input.actor, input.object, input.action);
}

export type ObjectCatalog = {
  put(record: StoredObject): Promise<void>;
  get(key: ObjectKey): Promise<StoredObject | undefined>;
  list(tenantId: TenantId): Promise<readonly StoredObject[]>;
  listAll(): Promise<readonly StoredObject[]>;
  markDeleted(key: ObjectKey, atMs: number): Promise<void>;
  markPhysicallyDeleted(key: ObjectKey, atMs: number): Promise<void>;
};

export type SignedAccess = {
  url: string;
  expiresAtMs: number;
};

export type ObjectStore = {
  signRead(key: ObjectKey, expiresInMs: number): Promise<SignedAccess>;
  signWrite(key: ObjectKey, expiresInMs: number): Promise<SignedAccess>;
  put(key: ObjectKey, bytes: Uint8Array): Promise<void>;
  delete(key: ObjectKey): Promise<void>;
  head(key: ObjectKey): Promise<{ sizeBytes: number } | undefined>;
};
