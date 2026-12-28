import { privateRpcPrefix, RATE_LIMITED_MESSAGE, serviceErrorPayloadSchema } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import type { ConfigActor } from "@acme/authz";
import { rateLimitsFor } from "@acme/config";
import type { createRateLimiter, RateLimit } from "@acme/security";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { PublicSettingsStore } from "./public-settings-store.ts";

const minuteMs = 60_000;
const hourMs = 3_600_000;
const accountWritePathPattern =
  /^\/private\/rpc\/account\/(?:[a-z-]+\/)*(?:update|create|delete|remove|set|change|write|save|verify)$/u;

export type RateLimiter = Pick<ReturnType<typeof createRateLimiter>, "check">;

export type ApiRateLimits = {
  limitSessionExchange(request: FastifyRequest, reply: FastifyReply): Promise<boolean>;
  limitPrivateRpc(
    request: FastifyRequest,
    reply: FastifyReply,
    principal: Principal,
    path: string,
  ): Promise<boolean>;
  limitStaffCommand(request: FastifyRequest, reply: FastifyReply, actor: ConfigActor): Promise<boolean>;
};

export function requestPath(request: Pick<FastifyRequest, "url">): string {
  return request.url.split("?", 1)[0] ?? "";
}

/** Uses Fastify's socket address instead of trusting unconfigured forwarding headers. */
export function clientAddressOf(request: Pick<FastifyRequest, "ip">): string {
  return request.ip.length > 0 ? request.ip : "unknown";
}

export function isPrivateRpcPath(path: string): boolean {
  return path === privateRpcPrefix || path.startsWith(`${privateRpcPrefix}/`);
}

export function isAccountWritePath(path: string): boolean {
  return accountWritePathPattern.test(path);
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

/** Checks rules from tightest to loosest so a refusal never records a hit against the looser rule. */
async function checkAll(
  rateLimiter: RateLimiter,
  request: FastifyRequest,
  reply: FastifyReply,
  rules: readonly RateLimit[],
  subject: string,
): Promise<boolean> {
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

export function createApiRateLimits(rateLimiter: RateLimiter, store: PublicSettingsStore): ApiRateLimits {
  const currentLimits = async () => rateLimitsFor((await store.read()).settings);
  return {
    async limitSessionExchange(request, reply) {
      const limits = await currentLimits();
      return checkAll(
        rateLimiter,
        request,
        reply,
        [
          { key: "sessionExchangeMinute", limit: limits.sessionExchangePerMinute, windowMs: minuteMs },
          { key: "sessionExchangeHour", limit: limits.sessionExchangePerHour, windowMs: hourMs },
        ],
        clientAddressOf(request),
      );
    },
    async limitPrivateRpc(request, reply, principal, path) {
      const limits = await currentLimits();
      const rules: RateLimit[] = [{ key: "signedIn", limit: limits.signedInPerMinute, windowMs: minuteMs }];
      if (isAccountWritePath(path)) {
        rules.push({ key: "accountWrites", limit: limits.accountWritesPerMinute, windowMs: minuteMs });
      }
      return checkAll(rateLimiter, request, reply, rules, principal.userId);
    },
    async limitStaffCommand(request, reply, actor) {
      const limits = await currentLimits();
      return checkAll(
        rateLimiter,
        request,
        reply,
        [{ key: "staffCommands", limit: limits.staffCommandsPerMinute, windowMs: minuteMs }],
        actor.userId,
      );
    },
  };
}
