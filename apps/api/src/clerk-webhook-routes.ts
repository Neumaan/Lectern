import { createHash } from "node:crypto";
import { parseClerkAccountEvent, verifyClerkWebhook } from "@acme/auth";
import { applyClerkAccountStatus, recordWebhookEventOnce, type Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";

export type ClerkWebhookOptions = {
  tenantId: TenantId;
  signingSecret: string;
  now?: () => number;
};

function verifiedJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
  }
}

export function registerClerkWebhookRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  database: Database,
  { tenantId, signingSecret, now = Date.now }: ClerkWebhookOptions,
): void {
  api.register((scope, _options, done) => {
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, parseDone) => {
      parseDone(null, body);
    });
    scope.post("/webhooks/clerk", async (request, reply) => {
      reply.header("cache-control", "no-store");
      const body = request.body;
      if (!Buffer.isBuffer(body)) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
      const eventId = await verifyClerkWebhook(body, request.headers, signingSecret, now());
      if (eventId === undefined) throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "INVALID_SIGNATURE" });
      const event = parseClerkAccountEvent(verifiedJson(body));
      if (event.kind === "invalid") throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["event"] });
      if (event.kind === "ignored") return reply.code(204).send();

      const { eventType, status, timestamp } = event;
      await database.withTenant(tenantId, async (tx) => {
        const { replayed } = await recordWebhookEventOnce(tx, {
          tenantId,
          provider: "clerk",
          eventId,
          eventType,
          payloadHash: createHash("sha256").update(body).digest("hex"),
          payload: { status, timestamp },
        });
        if (!replayed) await applyClerkAccountStatus(tx, event);
      });
      return reply.code(204).send();
    });
    done();
  });
}
