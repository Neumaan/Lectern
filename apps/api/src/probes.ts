import { READINESS_PATH } from "@acme/config";
import type { Database } from "@acme/db";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiRateLimits } from "./rate-limit.ts";
import type { StaffAuthorizer } from "./staff-authorization.ts";

export const livenessPath = "/healthz";
export const readinessPath = READINESS_PATH;

export function readinessHandler(
  database: Database | undefined,
  authorizeStaff: StaffAuthorizer | undefined,
  rateLimits: ApiRateLimits | undefined,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await authorizeStaff?.(request.headers.authorization, {
      permission: "ops:readiness",
      effect: "read",
    });
    if (actor === undefined) {
      return reply.code(404).send({ status: "not_found" });
    }
    if (rateLimits && !(await rateLimits.limitSignedIn(request, reply, actor))) return reply;
    const readiness = await database?.checkReadiness();
    if (readiness?.status === "ready") return { status: "ready" };
    return reply.code(503).send({ status: "unavailable" });
  };
}
