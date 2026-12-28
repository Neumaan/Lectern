import {
  FORBIDDEN_ORIGIN_MESSAGE,
  privateAccessErrors,
  privateSessionExchangePath,
  privateSessionPath,
  privateSessionRenewPath,
  privateSessionRevokeAllPath,
  privateSessionRevokePath,
  publicErrorPayloadSchema,
} from "@acme/api-contract";
import type { Principal, WorkspaceAuth } from "@acme/auth";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import { isPrivateRpcPath, requestPath, type ApiRateLimits } from "./rate-limit.ts";

export function applyCors(
  request: FastifyRequest,
  reply: FastifyReply,
  allowedOrigin: string | undefined,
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

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
}

const privatePrefix = "/private/";

export function isPrivateRequest(path: string): boolean {
  return path === "/private" || path.startsWith(privatePrefix);
}

export function registerPrivateRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  auth?: WorkspaceAuth,
  rateLimits?: ApiRateLimits,
) {
  api.decorateRequest("principal", null);
  api.addHook("onRequest", async (request, reply) => {
    const path = request.routeOptions.url ?? "";
    if (
      !isPrivateRequest(path) ||
      path === privateSessionPath ||
      path === privateSessionExchangePath ||
      path === privateSessionRenewPath ||
      path === privateSessionRevokePath ||
      path === privateSessionRevokeAllPath
    )
      return;

    const principal = await auth?.verify(request.headers.authorization);
    if (principal === undefined) return reply.code(401).send(privateAccessErrors.unauthorized);
    request.principal = principal;
    const rawPath = requestPath(request);
    if (
      rateLimits &&
      isPrivateRpcPath(rawPath) &&
      !(await rateLimits.limitPrivateRpc(request, reply, principal, rawPath))
    ) {
      return reply;
    }
  });

  api.get(privateSessionPath, async (request, reply) =>
    (await auth?.check(request.headers.authorization))
      ? reply.code(204).send()
      : reply.code(401).send(privateAccessErrors.unauthorized),
  );
  const missing = async (_request: FastifyRequest, reply: FastifyReply) =>
    reply.code(404).send(privateAccessErrors.unavailable);
  api.post(privateSessionExchangePath, async (request, reply) => {
    if (rateLimits && !(await rateLimits.limitSessionExchange(request, reply))) return reply;
    const authorization = request.headers.authorization;
    // The workspace server alone receives the workspace session grant.
    if (request.headers.origin !== undefined) {
      return (await auth?.check(authorization))
        ? missing(request, reply)
        : reply.code(401).send(privateAccessErrors.unauthorized);
    }
    const grant = await auth?.exchange(authorization);
    return grant ? reply.send(grant) : reply.code(401).send(privateAccessErrors.unauthorized);
  });
  api.post(privateSessionRenewPath, async (request, reply) => {
    if (rateLimits && !(await rateLimits.limitSessionExchange(request, reply))) return reply;
    const authorization = request.headers.authorization;
    // The workspace server alone renews the workspace session for the host cookie.
    if (request.headers.origin !== undefined) {
      return (await auth?.check(authorization))
        ? missing(request, reply)
        : reply.code(401).send(privateAccessErrors.unauthorized);
    }
    const grant = await auth?.renew(authorization);
    return grant ? reply.send(grant) : reply.code(401).send(privateAccessErrors.unauthorized);
  });
  api.post(privateSessionRevokePath, async (request, reply) => {
    const authorization = request.headers.authorization;
    // The workspace server alone ends the session on behalf of the browser cookie.
    if (request.headers.origin !== undefined) {
      return (await auth?.check(authorization))
        ? missing(request, reply)
        : reply.code(401).send(privateAccessErrors.unauthorized);
    }
    return (await auth?.revoke(authorization))
      ? reply.code(204).send()
      : reply.code(401).send(privateAccessErrors.unauthorized);
  });
  api.post(privateSessionRevokeAllPath, async (request, reply) => {
    const authorization = request.headers.authorization;
    // The workspace server alone revokes all sessions on behalf of the browser cookie.
    if (request.headers.origin !== undefined) {
      return (await auth?.check(authorization))
        ? missing(request, reply)
        : reply.code(401).send(privateAccessErrors.unauthorized);
    }
    return (await auth?.revokeAll(authorization))
      ? reply.code(204).send()
      : reply.code(401).send(privateAccessErrors.unauthorized);
  });
  api.all("/private", missing);
  api.all(`${privatePrefix}*`, missing);
}
