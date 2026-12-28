import type { TenantId, UserId } from "@acme/ids";
import type { AccessDecision } from "./policy.ts";

export type ConfigAction = "history" | "publish" | "rollback";

export const staffPermissions = [
  "config:history",
  "config:publish",
  "config:rollback",
  "config:repair",
  "ops:readiness",
] as const;
export type ConfigPermission = (typeof staffPermissions)[number];

const secondFactorRequirement: Record<ConfigPermission, "present" | "recent"> = {
  "config:history": "present",
  "config:publish": "recent",
  "config:rollback": "recent",
  "config:repair": "recent",
  "ops:readiness": "present",
};

export function evaluateStaffAccess(input: {
  permissions: readonly ConfigPermission[];
  permission: ConfigPermission;
  secondFactorAgeSeconds: number | undefined;
  staffSecondFactorMaxAgeSeconds: number;
}): "allowed" | "unavailable" | "reverification_required" {
  if (!input.permissions.includes(input.permission)) return "unavailable";
  const age = input.secondFactorAgeSeconds;
  if (age === undefined || !Number.isFinite(age) || age < 0) return "reverification_required";
  const hasRequiredFactor =
    secondFactorRequirement[input.permission] === "present" || age <= input.staffSecondFactorMaxAgeSeconds;
  return hasRequiredFactor ? "allowed" : "reverification_required";
}

export type ConfigActor = {
  readonly kind: "staff";
  readonly userId: UserId;
  readonly tenantId: TenantId;
  readonly permissions: readonly ConfigPermission[];
};

export type ConfigAccessDenialReason = "MISSING_CONTEXT" | "NOT_STAFF" | "PERMISSION_DENIED";

export type ConfigAccessDecision = { allowed: true } | { allowed: false; reason: ConfigAccessDenialReason };

const requiredPermissionByAction = new Map<ConfigAction, ConfigPermission>([
  ["history", "config:history"],
  ["publish", "config:publish"],
  ["rollback", "config:rollback"],
]);

export function evaluateConfigAccess(input: {
  actor?: ConfigActor | undefined;
  action?: ConfigAction | undefined;
}): ConfigAccessDecision {
  if (!input.actor || !input.action) {
    return { allowed: false, reason: "MISSING_CONTEXT" };
  }
  if (input.actor.kind !== "staff") {
    return { allowed: false, reason: "NOT_STAFF" };
  }
  const required = requiredPermissionByAction.get(input.action);
  if (required === undefined || !input.actor.permissions.includes(required)) {
    return { allowed: false, reason: "PERMISSION_DENIED" };
  }
  return { allowed: true };
}

export function canRepairConfigDelivery(actor: ConfigActor | undefined): AccessDecision {
  if (!actor || actor.kind !== "staff") {
    return { allowed: false, reason: "MISSING_CONTEXT" };
  }
  if (actor.permissions.includes("config:repair")) {
    return { allowed: true };
  }
  return { allowed: false, reason: "GRANT_PERMISSION_DENIED" };
}
