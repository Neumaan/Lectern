import { FORBIDDEN_ORIGIN_MESSAGE, publicErrorPayloadSchema } from "@acme/api-contract";
import type { VerifyWorkspaceSession } from "@acme/auth";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";

export function applyCors(
  request: FastifyRequest,
  reply: FastifyReply,
  allowedOrigin: string,
  privateRequest: boolean,
) {
  const origin = request.headers.origin;
  if (typeof origin !== "string") return false;
  if (origin !== allowedOrigin) {
    const payload = publicErrorPayloadSchema.parse({
      code: "FORBIDDEN",
      message: FORBIDDEN_ORIGIN_MESSAGE,
      requestId: request.id,
    });
    void reply.code(403).send(payload);
    return true;
  }
  reply.header("access-control-allow-origin", allowedOrigin);
  reply.header("vary", "origin");
  reply.header("access-control-allow-methods", "GET, POST, OPTIONS");
  reply.header("access-control-allow-headers", privateRequest ? "authorization, content-type" : "content-type");
  if (request.method === "OPTIONS") {
    void reply.code(204).send();
    return true;
  }
  return false;
}

const privatePrefix = "/private/";
const sessionPath = `${privatePrefix}session`;

export function isPrivateRequest(path: string): boolean {
  return path === "/private" || path.startsWith(privatePrefix);
}

export function registerPrivateRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  verify?: VerifyWorkspaceSession,
) {
  async function guard(request: FastifyRequest, reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    if (verify === undefined || !(await verify(request.headers.authorization))) {
      return reply.code(401).send({ code: "UNAUTHORIZED", message: "Authentication required." });
    }
    return undefined;
  }

  api.get(sessionPath, { onRequest: guard }, async (_request, reply) => reply.code(204).send());
  const missing = async (_request: FastifyRequest, reply: FastifyReply) =>
    reply.code(404).send({ code: "NOT_FOUND", message: "Page not found." });
  api.all("/private", { onRequest: guard }, missing);
  api.all(`${privatePrefix}*`, { onRequest: guard }, missing);
}
