import type { ArtifactId, TenantId, UserId } from "@acme/ids";

export type ArtifactAction = "view" | "edit" | "publish" | "comment" | "download" | "revoke" | "delete";

export type DenialReason =
  | "MISSING_CONTEXT"
  | "TENANT_MISMATCH"
  | "NOT_OWNER"
  | "ENTITLEMENT_EXPIRED"
  | "GRANT_REQUIRED"
  | "GRANT_REVOKED"
  | "GRANT_EXPIRED"
  | "GRANT_PERMISSION_DENIED"
  | "OWNER_ACCOUNT_DISABLED"
  | "NO_PUBLISHED_REVISION";

export type ShareGrant = {
  artifactId: ArtifactId;
  revoked: boolean;
  expiresAtMs: number | null;
  permissions: {
    view: boolean;
    comment: boolean;
    download: boolean;
  };
};

export type KeptArtifactAction = "view" | "delete" | "revoke";

export type OwnerActor = {
  kind: "owner";
  userId: UserId;
  tenantId: TenantId;
  entitlement: "active" | "expired";
  /** Actions allowed after paid access ends. Defaults to view, delete and revoke. */
  keptActions?: readonly KeptArtifactAction[];
};

export type GuestActor = {
  kind: "guest";
  grant?: ShareGrant;
};

export type ActorContext = OwnerActor | GuestActor;

export type ArtifactTarget = {
  id: ArtifactId;
  tenantId: TenantId;
  ownerId: UserId;
  ownerAccountStatus: "active" | "disabled";
  hasPublishedRevision: boolean;
};

export type AccessDecision = { allowed: true } | { allowed: false; reason: DenialReason };

export type AccessInput = {
  actor?: ActorContext;
  target?: ArtifactTarget;
  action?: ArtifactAction;
  nowMs?: number;
};

function deny(reason: DenialReason): AccessDecision {
  return { allowed: false, reason };
}

const defaultKeptActions: readonly KeptArtifactAction[] = ["view", "delete", "revoke"];

function isKeptAction(action: ArtifactAction): action is KeptArtifactAction {
  return action === "view" || action === "delete" || action === "revoke";
}

// Source: .scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering (expired owners may view, delete, or revoke; not edit/download/publish)
function evaluateOwner(actor: OwnerActor, target: ArtifactTarget, action: ArtifactAction): AccessDecision {
  if (actor.tenantId !== target.tenantId) return deny("TENANT_MISMATCH");
  if (actor.userId !== target.ownerId) return deny("NOT_OWNER");
  if (actor.entitlement === "active") return { allowed: true };
  const kept = actor.keptActions ?? defaultKeptActions;
  if (isKeptAction(action) && kept.includes(action)) return { allowed: true };
  return deny("ENTITLEMENT_EXPIRED");
}

function hasGuestPermission(grant: ShareGrant, action: ArtifactAction): boolean {
  if (action === "view") return grant.permissions.view;
  if (action === "comment") return grant.permissions.comment;
  if (action === "download") return grant.permissions.download;
  return false;
}

function isGrantExpired(expiresAtMs: number | null, nowMs: number): boolean {
  if (expiresAtMs === null) return false;
  if (!Number.isFinite(expiresAtMs)) return true;
  return nowMs >= expiresAtMs;
}

function evaluateGuest(
  actor: GuestActor,
  target: ArtifactTarget,
  action: ArtifactAction,
  nowMs: number,
): AccessDecision {
  if (target.ownerAccountStatus !== "active") return deny("OWNER_ACCOUNT_DISABLED");
  const grant = actor.grant;
  if (!grant || grant.artifactId !== target.id) return deny("GRANT_REQUIRED");
  if (grant.revoked) return deny("GRANT_REVOKED");
  if (isGrantExpired(grant.expiresAtMs, nowMs)) return deny("GRANT_EXPIRED");
  if (!target.hasPublishedRevision) return deny("NO_PUBLISHED_REVISION");
  return hasGuestPermission(grant, action) ? { allowed: true } : deny("GRANT_PERMISSION_DENIED");
}

export function evaluateArtifactAccess(input: AccessInput): AccessDecision {
  if (
    !input.actor ||
    !input.target ||
    !input.action ||
    input.nowMs === undefined ||
    !Number.isFinite(input.nowMs)
  ) {
    return deny("MISSING_CONTEXT");
  }
  if (input.actor.kind === "owner") {
    return evaluateOwner(input.actor, input.target, input.action);
  }
  return evaluateGuest(input.actor, input.target, input.action, input.nowMs);
}

/** Denied and missing artifacts look the same. The caller renders `copy.artifactUnavailableMessage`. */
export function toPublicUnavailableResponse(): { status: 404; code: "NOT_FOUND" } {
  return { status: 404, code: "NOT_FOUND" };
}
