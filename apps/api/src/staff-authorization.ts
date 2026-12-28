import type { WorkspaceAuth } from "@acme/auth";
import { evaluateStaffAccess, type ConfigActor, type ConfigPermission } from "@acme/authz";
import type { ConsumerLimits } from "@acme/config";
import { listStaffPermissions, type Database } from "@acme/db";
import { ReverificationRequiredFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";

export type StaffAuthorizationOptions = ConsumerLimits["staffAuthorization"] & {
  operationsTenantId: TenantId | undefined;
};

/** A missing grant uses the route's 404. A permitted caller can receive the second-factor challenge. */
export function createStaffAuthorizer(
  database: Database,
  auth: WorkspaceAuth | undefined,
  options: StaffAuthorizationOptions,
) {
  const { operationsTenantId, staffSecondFactorMaxAgeSeconds } = options;
  return async (
    authorization: string | undefined,
    permission: ConfigPermission,
  ): Promise<ConfigActor | undefined> => {
    if (operationsTenantId === undefined) return undefined;
    const principal = await auth?.verify(authorization);
    if (principal === undefined) return undefined;

    const permissions = await database.withTenant(operationsTenantId, (tx) =>
      listStaffPermissions(tx, principal.userId),
    );
    const access = evaluateStaffAccess({
      permission,
      permissions,
      secondFactorAgeSeconds: principal.secondFactorAgeSeconds,
      staffSecondFactorMaxAgeSeconds,
    });
    if (access === "unavailable") return undefined;
    if (access === "reverification_required") {
      throw new ReverificationRequiredFailure({ code: "REVERIFICATION_REQUIRED" });
    }
    return { kind: "staff", userId: principal.userId, tenantId: operationsTenantId, permissions };
  };
}
