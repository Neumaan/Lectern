import type { ConfigActor } from "@acme/authz";
import {
  CONFIG_HISTORY_PATH,
  LABELS_MEDIA_TYPE,
  MARKETING_MEDIA_TYPE,
  ONBOARDING_MEDIA_TYPE,
  CONFIG_PUBLISH_PATH,
  CONFIG_REPAIR_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
} from "@acme/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import { acceptsBilling } from "./catalog-refusal.ts";
import type { ApiRateLimits } from "./rate-limit.ts";
import type { RuntimeSettingsService } from "./runtime-settings-service.ts";
import type { StaffAuthorizer, StaffRequirement } from "./staff-authorization.ts";

type ConfigRouteHost = {
  get(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
  post(path: string, handler: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>): unknown;
};

type AuthorizeStaffParams = {
  request: FastifyRequest;
  reply: FastifyReply;
  authorize: StaffAuthorizer;
  requirement: StaffRequirement;
  rateLimits?: ApiRateLimits | undefined;
};

async function authorizeStaff({
  request,
  reply,
  authorize,
  requirement,
  rateLimits,
}: AuthorizeStaffParams): Promise<ConfigActor | undefined> {
  const actor = await authorize(request.headers.authorization, requirement).catch((error: unknown) => {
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

/** Answers 200 once the public copy is delivered, or 202 while its delivery is pending. */
function sendOutcome<T extends { status: string }>(reply: FastifyReply, outcome: T) {
  return reply.code(outcome.status === "delivered" ? 200 : 202).send(outcome);
}

function publishVisibility(request: FastifyRequest) {
  const accept = request.headers.accept;
  const onboarding = accept === ONBOARDING_MEDIA_TYPE;
  const billing = onboarding || acceptsBilling(request);
  return {
    extended: billing || accept === LABELS_MEDIA_TYPE || accept === MARKETING_MEDIA_TYPE,
    billing,
  };
}

export function registerConfigRoutes(
  api: ConfigRouteHost,
  service: RuntimeSettingsService,
  authorize: StaffAuthorizer,
  rateLimits?: ApiRateLimits,
): void {
  const guard = (request: FastifyRequest, reply: FastifyReply, requirement: StaffRequirement) =>
    authorizeStaff({ request, reply, authorize, requirement, rateLimits });

  api.get(CONFIG_HISTORY_PATH, async (request, reply) => {
    const actor = await guard(request, reply, { permission: "config:history", effect: "read" });
    return actor ? service.getHistory(actor, acceptsBilling(request)) : reply;
  });

  // A review changes nothing, so it does not ask for a recent second factor.
  api.post(CONFIG_REVIEW_PATH, async (request, reply) => {
    const actor = await guard(request, reply, { permission: "config:publish", effect: "read" });
    return actor ? service.review(actor, request.body, acceptsBilling(request)) : reply;
  });

  api.post(CONFIG_PUBLISH_PATH, async (request, reply) => {
    const actor = await guard(request, reply, { permission: "config:publish", effect: "change" });
    return actor
      ? sendOutcome(reply, await service.publish(actor, request.body, publishVisibility(request)))
      : reply;
  });

  api.post(CONFIG_ROLLBACK_PATH, async (request, reply) => {
    const actor = await guard(request, reply, { permission: "config:rollback", effect: "change" });
    return actor ? sendOutcome(reply, await service.rollback(actor, request.body)) : reply;
  });

  api.post(CONFIG_REPAIR_PATH, async (request, reply) => {
    const actor = await guard(request, reply, { permission: "config:repair", effect: "change" });
    return actor ? sendOutcome(reply, await service.repairDelivery(actor, request.body ?? {})) : reply;
  });
}
