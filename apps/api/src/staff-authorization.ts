import type { WorkspaceAuth } from "@acme/auth";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiRateLimits } from "./rate-limit.ts";
import { canOpenStaffConsole, evaluateStaffAccess, type ConfigActor, type ConfigPermission } from "@acme/authz";
import type { ConsumerLimits } from "@acme/config";
import { listStaffPermissions, type Database } from "@acme/db";
import { ReverificationRequiredFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";

export type StaffAuthorizationOptions = ConsumerLimits["staffAuthorization"] & {
  operationsTenantId: TenantId | undefined;
};

/** What a staff route asks for. A `read` needs a second factor, and a `change` needs a recent one. */
export type StaffRequirement = { permission: ConfigPermission; effect: "read" | "change" };

export type StaffAuthorizer = (
  authorization: string | undefined,
  requirement: StaffRequirement,
) => Promise<ConfigActor | undefined>;

function createStaffActorReader(
  database: Database,
  auth: WorkspaceAuth | undefined,
  operationsTenantId: TenantId | undefined,
) {
  return async (authorization: string | undefined) => {
    if (operationsTenantId === undefined) return undefined;
    const principal = await auth?.verify(authorization);
    if (principal === undefined) return undefined;

    const permissions = await database.withTenant(operationsTenantId, (tx) =>
      listStaffPermissions(tx, principal.userId),
    );
    const actor: ConfigActor = {
      kind: "staff",
      userId: principal.userId,
      tenantId: operationsTenantId,
      permissions,
    };
    return { actor, secondFactorAgeSeconds: principal.secondFactorAgeSeconds };
  };
}

/** Reads staff grants from the operations tenant for each authenticated request. */
export function createStaffAuthorizer(
  database: Database,
  auth: WorkspaceAuth | undefined,
  options: StaffAuthorizationOptions,
) {
  const { operationsTenantId, staffSecondFactorMaxAgeSeconds } = options;
  const readActor = createStaffActorReader(database, auth, operationsTenantId);

  const authorize: StaffAuthorizer = async (authorization, { permission, effect }) => {
    const staff = await readActor(authorization);
    if (staff === undefined) return undefined;
    const access = evaluateStaffAccess({
      permission,
      effect,
      permissions: staff.actor.permissions,
      secondFactorAgeSeconds: staff.secondFactorAgeSeconds,
      staffSecondFactorMaxAgeSeconds,
    });
    if (access === "unavailable") return undefined;
    if (access === "reverification_required") {
      throw new ReverificationRequiredFailure({ code: "REVERIFICATION_REQUIRED" });
    }
    return staff.actor;
  };

  /** The signed-in staff member the console opens for, or nothing. */
  const consoleActor = async (authorization: string | undefined): Promise<ConfigActor | undefined> => {
    const staff = await readActor(authorization);
    return staff !== undefined && canOpenStaffConsole(staff.actor.permissions) ? staff.actor : undefined;
  };

  return { authorize, consoleActor };
}

/** Answers the workspace server's question whether the console opens for a session. */
export function staffConsoleAccessHandler(
  readConsoleActor: ((authorization: string | undefined) => Promise<ConfigActor | undefined>) | undefined,
  rateLimits: ApiRateLimits | undefined,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await readConsoleActor?.(request.headers.authorization);
    if (actor === undefined) return reply.callNotFound();
    if (rateLimits && !(await rateLimits.limitSignedIn(request, reply, actor))) return reply;
    return reply.code(204).send();
  };
}
