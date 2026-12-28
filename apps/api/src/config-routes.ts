import type { ConfigActor, ConfigPermission } from "@acme/authz";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiRateLimits } from "./rate-limit.ts";
import type { RuntimeSettingsService } from "./runtime-settings-service.ts";

export type StaffAuthorizer = (
  authorization: string | undefined,
  permission: ConfigPermission,
) => Promise<ConfigActor | undefined>;

type ConfigRouteHost = {
  get(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
  post(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
};

async function authorizeStaff(
  request: FastifyRequest,
  reply: FastifyReply,
  authorize: StaffAuthorizer,
  permission: ConfigPermission,
  rateLimits?: ApiRateLimits,
): Promise<ConfigActor | undefined> {
  const actor = await authorize(request.headers.authorization, permission).catch((error: unknown) => {
    reply.header("cache-control", "no-store");
    throw error;
  });
  if (actor === undefined) {
    reply.callNotFound();
    return undefined;
  }
  reply.header("cache-control", "no-store");
  if (rateLimits && !(await rateLimits.limitStaffCommand(request, reply, actor))) {
    return undefined;
  }
  return actor;
}

export function registerConfigRoutes(
  api: ConfigRouteHost,
  service: RuntimeSettingsService,
  authorize: StaffAuthorizer,
  rateLimits?: ApiRateLimits,
): void {
  api.get("/internal/config/history", async (request, reply) => {
    const actor = await authorizeStaff(request, reply, authorize, "config:history", rateLimits);
    return actor ? service.getHistory(actor) : reply;
  });

  api.post("/internal/config/review", async (request, reply) => {
    const actor = await authorizeStaff(request, reply, authorize, "config:publish", rateLimits);
    return actor ? service.review(actor, request.body) : reply;
  });

  api.post("/internal/config/publish", async (request, reply) => {
    const actor = await authorizeStaff(request, reply, authorize, "config:publish", rateLimits);
    if (actor === undefined) return reply;
    const outcome = await service.publish(actor, request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/rollback", async (request, reply) => {
    const actor = await authorizeStaff(request, reply, authorize, "config:rollback", rateLimits);
    if (actor === undefined) return reply;
    const outcome = await service.rollback(actor, request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/repair-delivery", async (request, reply) => {
    const actor = await authorizeStaff(request, reply, authorize, "config:repair", rateLimits);
    if (actor === undefined) return reply;
    const outcome = await service.repairDelivery(actor, request.body ?? {});
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });
}
