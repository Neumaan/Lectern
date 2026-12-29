import { parseClerkAccountEvent, verifyClerkWebhook } from "@acme/auth";
import { applyClerkAccountStatus, recordWebhookEventOnce, type Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { parseRawJsonBody, registerRawJsonPost, sha256Hex } from "./webhook-raw-body.ts";

export type ClerkWebhookOptions = {
  tenantId: TenantId;
  signingSecret: string;
  /** How far the signed timestamp may be from this clock. */
  toleranceSeconds: number;
  now?: () => number;
};

export function registerClerkWebhookRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  database: Database,
  { tenantId, signingSecret, toleranceSeconds, now = Date.now }: ClerkWebhookOptions,
): void {
  registerRawJsonPost(api, "/webhooks/clerk", async (body, request, reply) => {
    const eventId = await verifyClerkWebhook(body, request.headers, {
      signingSecret,
      toleranceSeconds,
      nowMs: now(),
    });
    if (eventId === undefined) throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "INVALID_SIGNATURE" });
    const event = parseClerkAccountEvent(parseRawJsonBody(body));
    if (event.kind === "invalid") throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["event"] });
    if (event.kind === "ignored") return reply.code(204).send();

    const { eventType, status, timestamp } = event;
    await database.withTenant(tenantId, async (tx) => {
      const { replayed } = await recordWebhookEventOnce(tx, {
        tenantId,
        provider: "clerk",
        eventId,
        eventType,
        payloadHash: sha256Hex(body),
        payload: { status, timestamp },
      });
      if (!replayed) await applyClerkAccountStatus(tx, event);
    });
    return reply.code(204).send();
  });
}
