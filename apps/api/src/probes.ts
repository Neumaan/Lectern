import type { Database } from "@acme/db";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createHash, timingSafeEqual } from "node:crypto";

export const livenessPath = "/healthz";
export const readinessPath = "/readyz";

export function readinessHandler(database: Database | undefined, readinessToken: string | undefined) {
  const digest = (token: string) => createHash("sha256").update(token).digest();
  const expected = readinessToken === undefined ? undefined : digest(readinessToken);
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const supplied = /^Bearer +([A-Za-z0-9_-]{32,256})$/iu.exec(request.headers.authorization ?? "")?.[1];
    if (expected === undefined || supplied === undefined || !timingSafeEqual(expected, digest(supplied))) {
      return reply.code(404).send({ status: "not_found" });
    }
    const readiness = await database?.checkReadiness();
    if (readiness?.status === "ready") return { status: "ready" };
    return reply.code(503).send({ status: "unavailable" });
  };
}
