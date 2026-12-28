import type { ConfigActor, ConfigPermission } from "@acme/authz";
import type { Database } from "@acme/db";
import type { FastifyReply, FastifyRequest } from "fastify";

export const livenessPath = "/healthz";
export const readinessPath = "/readyz";

export type StaffAuthorizer = (
  authorization: string | undefined,
  permission: ConfigPermission,
) => Promise<ConfigActor | undefined>;

export function readinessHandler(database: Database | undefined, authorizeStaff: StaffAuthorizer | undefined) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await authorizeStaff?.(request.headers.authorization, "ops:readiness");
    if (actor === undefined) {
      return reply.code(404).send({ status: "not_found" });
    }
    const readiness = await database?.checkReadiness();
    if (readiness?.status === "ready") return { status: "ready" };
    return reply.code(503).send({ status: "unavailable" });
  };
}
