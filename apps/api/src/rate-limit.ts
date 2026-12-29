import {
  isPrivateRpcWritePath,
  RATE_LIMITED_MESSAGE,
  serviceErrorPayloadSchema,
  workspaceClientAddressHeader,
  workspaceProxySecretHeader,
} from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import type { ConfigActor } from "@acme/authz";
import { rateLimitsFor } from "@acme/config";
import type { createRateLimiter, RateLimit } from "@acme/security";
import type { UserId } from "@acme/ids";
import type { FastifyReply, FastifyRequest } from "fastify";
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { PublicSettingsStore } from "./public-settings-store.ts";

const minuteMs = 60_000;
const hourMs = 3_600_000;

export type RateLimiter = Pick<ReturnType<typeof createRateLimiter>, "check">;

export type ApiRateLimits = {
  limitSessionExchange(request: FastifyRequest, reply: FastifyReply): Promise<boolean>;
  limitPrivateRpc(
    request: FastifyRequest,
    reply: FastifyReply,
    principal: Principal,
    path: string,
  ): Promise<boolean>;
  /** Counts a request by a signed-in user that has no tighter limit of its own. */
  limitSignedIn(request: FastifyRequest, reply: FastifyReply, user: { userId: UserId }): Promise<boolean>;
  limitStaffCommand(request: FastifyRequest, reply: FastifyReply, actor: ConfigActor): Promise<boolean>;
};

export function requestPath(request: Pick<FastifyRequest, "url">): string {
  return request.url.split("?", 1)[0] ?? "";
}

const digest = (value: string) => createHash("sha256").update(value).digest();

function forwardedClientAddress(headers: FastifyRequest["headers"], proxySecret: string): string | undefined {
  const secret = headers[workspaceProxySecretHeader];
  const address = headers[workspaceClientAddressHeader];
  if (typeof secret !== "string" || typeof address !== "string") return undefined;
  // Digests have one length, so the comparison takes the same time for every presented secret.
  const trusted = timingSafeEqual(digest(secret), digest(proxySecret));
  return trusted && isIP(address) !== 0 ? address : undefined;
}

/**
 * The address a session request is counted against. The workspace server sends every visitor's session requests, so
 * it forwards the visitor's address beside the shared secret. Any other caller is counted by its own connection.
 */
export function clientAddressOf(
  request: Pick<FastifyRequest, "ip" | "headers">,
  proxySecret: string | undefined,
): string {
  const forwarded = proxySecret === undefined ? undefined : forwardedClientAddress(request.headers, proxySecret);
  return forwarded ?? (request.ip.length > 0 ? request.ip : "unknown");
}

export function retryAfterSeconds(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 1_000));
}

function sendRateLimited(reply: FastifyReply, requestId: string, retryAfterMs: number) {
  const payload = serviceErrorPayloadSchema.parse({
    code: "RATE_LIMITED",
    message: RATE_LIMITED_MESSAGE,
    requestId,
  });
  void reply
    .code(429)
    .header("cache-control", "no-store")
    .header("retry-after", String(retryAfterSeconds(retryAfterMs)))
    .send(payload);
}

type CheckAllParams = {
  rateLimiter: RateLimiter;
  request: FastifyRequest;
  reply: FastifyReply;
  rules: readonly RateLimit[];
  subject: string;
};

/** Checks rules from tightest to loosest so a refusal never records a hit against the looser rule. */
async function checkAll({ rateLimiter, request, reply, rules, subject }: CheckAllParams): Promise<boolean> {
  const ordered = [...rules].sort((first, second) => first.limit - second.limit);
  for (const rule of ordered) {
    const decision = await rateLimiter.check(rule, subject);
    if (!decision.allowed) {
      sendRateLimited(reply, request.id, decision.retryAfterMs);
      return false;
    }
  }
  return true;
}

export function createApiRateLimits(
  rateLimiter: RateLimiter,
  store: PublicSettingsStore,
  workspaceProxySecret?: string,
): ApiRateLimits {
  type Limits = ReturnType<typeof rateLimitsFor>;
  const check = async (
    request: FastifyRequest,
    reply: FastifyReply,
    subject: string,
    rulesFrom: (limits: Limits) => readonly RateLimit[],
  ) => {
    const rules = rulesFrom(rateLimitsFor((await store.read()).settings));
    return checkAll({ rateLimiter, request, reply, rules, subject });
  };
  const signedIn = (limits: Limits): RateLimit => ({
    key: "signedIn",
    limit: limits.signedInPerMinute,
    windowMs: minuteMs,
  });
  return {
    limitSessionExchange: (request, reply) =>
      check(request, reply, clientAddressOf(request, workspaceProxySecret), (limits) => [
        { key: "sessionExchangeMinute", limit: limits.sessionExchangePerMinute, windowMs: minuteMs },
        { key: "sessionExchangeHour", limit: limits.sessionExchangePerHour, windowMs: hourMs },
      ]),
    limitPrivateRpc: (request, reply, { userId }, path) =>
      check(request, reply, userId, (limits) => [
        signedIn(limits),
        ...(isPrivateRpcWritePath(path)
          ? [{ key: "accountWrites" as const, limit: limits.accountWritesPerMinute, windowMs: minuteMs }]
          : []),
      ]),
    limitSignedIn: (request, reply, { userId }) => check(request, reply, userId, (limits) => [signedIn(limits)]),
    limitStaffCommand: (request, reply, { userId }) =>
      check(request, reply, userId, (limits) => [
        { key: "staffCommands", limit: limits.staffCommandsPerMinute, windowMs: minuteMs },
      ]),
  };
}
