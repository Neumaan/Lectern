import type { ConfigActor } from "@acme/authz";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiRateLimits } from "./rate-limit.ts";
import type { RuntimeSettingsService } from "./runtime-settings-service.ts";

export type LocalOperatorHarness = {
  readonly enabled: true;
  resolveActor(request: FastifyRequest): ConfigActor | undefined;
};

type ConfigRouteHost = {
  get(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
  post(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
};

export function registerConfigRoutes(
  api: ConfigRouteHost,
  service: RuntimeSettingsService,
  harness: LocalOperatorHarness,
  rateLimits?: ApiRateLimits,
): void {
  const resolveAllowedActor = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = harness.resolveActor(request);
    if (actor && rateLimits && !(await rateLimits.limitStaffCommand(request, reply, actor))) {
      return { allowed: false as const, actor };
    }
    return { allowed: true as const, actor };
  };

  api.get("/internal/config/history", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const resolved = await resolveAllowedActor(request, reply);
    if (!resolved.allowed) return reply;
    return service.getHistory(resolved.actor);
  });

  api.post("/internal/config/review", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const resolved = await resolveAllowedActor(request, reply);
    if (!resolved.allowed) return reply;
    return service.review(resolved.actor, request.body);
  });

  api.post("/internal/config/publish", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const resolved = await resolveAllowedActor(request, reply);
    if (!resolved.allowed) return reply;
    const outcome = await service.publish(resolved.actor, request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/rollback", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const resolved = await resolveAllowedActor(request, reply);
    if (!resolved.allowed) return reply;
    const outcome = await service.rollback(resolved.actor, request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/repair-delivery", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const resolved = await resolveAllowedActor(request, reply);
    if (!resolved.allowed) return reply;
    const outcome = await service.repairDelivery(resolved.actor, request.body ?? {});
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });
}
