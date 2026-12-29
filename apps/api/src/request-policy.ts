import {
  FORBIDDEN_ORIGIN_MESSAGE,
  isPrivateRpcPath,
  privateAccessErrors,
  privateSessionExchangePath,
  privateSessionPath,
  privateSessionRenewFailureHeader,
  privateSessionRenewPath,
  privateSessionReverifyInputSchema,
  privateSessionReverifyPath,
  privateSessionRevokeAllPath,
  privateSessionRevokePath,
  publicErrorPayloadSchema,
} from "@acme/api-contract";
import type { Principal, WorkspaceAuth, WorkspaceSessionGrant, WorkspaceSessionRenewResult } from "@acme/auth";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import { requestPath, type ApiRateLimits } from "./rate-limit.ts";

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
const sessionPaths = new Set([
  privateSessionPath,
  privateSessionExchangePath,
  privateSessionRenewPath,
  privateSessionReverifyPath,
  privateSessionRevokePath,
  privateSessionRevokeAllPath,
]);

export function isPrivateRequest(path: string): boolean {
  return path === "/private" || path.startsWith(privatePrefix);
}

const sendUnavailable = async (_request: FastifyRequest, reply: FastifyReply) =>
  reply.code(404).send(privateAccessErrors.unavailable);

function serverOnlySessionRoute(
  auth: WorkspaceAuth | undefined,
  action: (authorization: string | undefined, request: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
  rateLimits?: ApiRateLimits,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (rateLimits && !(await rateLimits.limitSessionExchange(request, reply))) return reply;
    const authorization = request.headers.authorization;
    // The workspace server alone creates, renews or ends workspace sessions for the host cookie.
    if (request.headers.origin !== undefined) {
      return (await auth?.check(authorization))
        ? sendUnavailable(request, reply)
        : reply.code(401).send(privateAccessErrors.unauthorized);
    }
    return action(authorization, request, reply);
  };
}

function sendBooleanSessionResult(reply: FastifyReply, ok: boolean | undefined) {
  return ok ? reply.code(204).send() : reply.code(401).send(privateAccessErrors.unauthorized);
}

function sendGrantResult(reply: FastifyReply, grant: WorkspaceSessionGrant | undefined) {
  return grant ? reply.send(grant) : reply.code(401).send(privateAccessErrors.unauthorized);
}

function sendRenewResult(reply: FastifyReply, result: WorkspaceSessionRenewResult) {
  if (result !== undefined && "failure" in result) {
    reply.header(privateSessionRenewFailureHeader, result.failure);
    return sendGrantResult(reply, undefined);
  }
  return sendGrantResult(reply, result);
}

function reverifySessionRoute(auth: WorkspaceAuth | undefined, rateLimits: ApiRateLimits | undefined) {
  return serverOnlySessionRoute(
    auth,
    async (authorization, request, reply) => {
      const parsed = privateSessionReverifyInputSchema.safeParse(request.body);
      const grant = parsed.success ? await auth?.reverify(authorization, parsed.data.token) : undefined;
      return sendGrantResult(reply, grant);
    },
    rateLimits,
  );
}

function registerSessionRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  auth?: WorkspaceAuth,
  rateLimits?: ApiRateLimits,
) {
  api.get(privateSessionPath, async (request, reply) =>
    sendBooleanSessionResult(reply, await auth?.check(request.headers.authorization)),
  );
  const boolRoute = (run: (authorization: string | undefined) => Promise<boolean> | undefined) =>
    serverOnlySessionRoute(auth, async (authorization, _req, reply) =>
      sendBooleanSessionResult(reply, await run(authorization)),
    );

  const exchange = async (authorization: string | undefined, _request: FastifyRequest, reply: FastifyReply) =>
    sendGrantResult(reply, await auth?.exchange(authorization));
  const renew = async (authorization: string | undefined, _request: FastifyRequest, reply: FastifyReply) =>
    sendRenewResult(reply, await auth?.renew(authorization));
  api.post(privateSessionExchangePath, serverOnlySessionRoute(auth, exchange, rateLimits));
  api.post(privateSessionRenewPath, serverOnlySessionRoute(auth, renew, rateLimits));
  api.post(privateSessionReverifyPath, reverifySessionRoute(auth, rateLimits));
  api.post(
    privateSessionRevokePath,
    boolRoute((h) => auth?.revoke(h)),
  );
  api.post(
    privateSessionRevokeAllPath,
    boolRoute((h) => auth?.revokeAll(h)),
  );
}

export function registerPrivateRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  auth?: WorkspaceAuth,
  rateLimits?: ApiRateLimits,
) {
  api.decorateRequest("principal", null);
  api.addHook("onRequest", async (request, reply) => {
    const path = request.routeOptions.url ?? "";
    if (!isPrivateRequest(path) || sessionPaths.has(path)) return;
    const principal = await auth?.verify(request.headers.authorization);
    if (principal === undefined) return reply.code(401).send(privateAccessErrors.unauthorized);
    request.principal = principal;
    const rawPath = requestPath(request);
    if (rateLimits && isPrivateRpcPath(rawPath)) {
      if (!(await rateLimits.limitPrivateRpc(request, reply, principal, rawPath))) return reply;
    }
  });
  registerSessionRoutes(api, auth, rateLimits);
  api.all("/private", sendUnavailable);
  api.all(`${privatePrefix}*`, sendUnavailable);
}
