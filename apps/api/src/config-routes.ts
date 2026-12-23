import type { ConfigActor } from "@acme/authz";
import type { FastifyReply, FastifyRequest } from "fastify";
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
): void {
  api.get("/internal/config/history", async (request, reply) => {
    reply.header("cache-control", "no-store");
    return service.getHistory(harness.resolveActor(request));
  });

  api.post("/internal/config/review", async (request, reply) => {
    reply.header("cache-control", "no-store");
    return service.review(harness.resolveActor(request), request.body);
  });

  api.post("/internal/config/publish", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const outcome = await service.publish(harness.resolveActor(request), request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/rollback", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const outcome = await service.rollback(harness.resolveActor(request), request.body);
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });

  api.post("/internal/config/repair-delivery", async (request, reply) => {
    reply.header("cache-control", "no-store");
    const outcome = await service.repairDelivery(harness.resolveActor(request), request.body ?? {});
    return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
  });
}
