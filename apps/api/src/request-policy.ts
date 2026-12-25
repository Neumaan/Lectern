import {
  FORBIDDEN_ORIGIN_MESSAGE,
  privateAccessErrors,
  privateSessionExchangePath,
  privateSessionPath,
  publicErrorPayloadSchema,
} from "@acme/api-contract";
import type { WorkspaceAuth } from "@acme/auth";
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

export function isPrivateRequest(path: string): boolean {
  return path === "/private" || path.startsWith(privatePrefix);
}

export function registerPrivateRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  auth?: WorkspaceAuth,
) {
  async function guard(request: FastifyRequest, reply: FastifyReply) {
    reply.header("cache-control", "no-store");
    if (auth === undefined || !(await auth.verify(request.headers.authorization))) {
      return reply.code(401).send(privateAccessErrors.unauthorized);
    }
    return undefined;
  }

  api.get(privateSessionPath, { onRequest: guard }, async (_request, reply) => reply.code(204).send());
  const missing = async (_request: FastifyRequest, reply: FastifyReply) =>
    reply.code(404).send(privateAccessErrors.unavailable);
  api.post(privateSessionExchangePath, { onRequest: guard }, async (request, reply) => {
    // Only the workspace server may hold the long-lived session, so browser calls look like any missing route.
    if (request.headers.origin !== undefined) return missing(request, reply);
    const grant = await auth?.exchange(request.headers.authorization);
    return grant ? reply.send(grant) : reply.code(401).send(privateAccessErrors.unauthorized);
  });
  api.all("/private", { onRequest: guard }, missing);
  api.all(`${privatePrefix}*`, { onRequest: guard }, missing);
}
