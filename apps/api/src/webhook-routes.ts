import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { recordWebhookEventOnce, type Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";

export const WEBHOOK_SIGNATURE_HEADER = "x-webhook-signature";
export const WEBHOOK_TEST_PATH = "/internal/webhooks/test";

export type LocalWebhookHarness = {
  readonly enabled: true;
  readonly provider: string;
  readonly tenantId: TenantId;
  readonly signingSecret: string;
};

const webhookEventEnvelopeSchema = z
  .object({
    eventId: z.string().trim().min(1).max(128),
    eventType: z.string().trim().min(1).max(128),
    data: z.record(z.string(), z.unknown()),
  })
  .strict();

export function signWebhookPayload(rawBody: Buffer | string, signingSecret: string): string {
  const digest = createHmac("sha256", signingSecret).update(rawBody).digest("hex");
  return `sha256=${digest}`;
}

function verifyWebhookSignature(rawBody: Buffer, headerValue: unknown, signingSecret: string): boolean {
  if (typeof headerValue !== "string") return false;
  const match = /^sha256=([0-9a-f]{64})$/iu.exec(headerValue.trim());
  if (!match || match[1] === undefined) return false;
  const expected = createHmac("sha256", signingSecret).update(rawBody).digest();
  const received = Buffer.from(match[1], "hex");
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}

function parseVerifiedEnvelope(rawBody: Buffer) {
  let json: unknown;
  try {
    json = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
  }
  const parsed = webhookEventEnvelopeSchema.safeParse(json);
  if (!parsed.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["event"] });
  }
  return parsed.data;
}

export function registerWebhookRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  database: Database,
  harness: LocalWebhookHarness,
): void {
  api.register((scope, _options, done) => {
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, parseDone) => {
      parseDone(null, body);
    });

    scope.post(WEBHOOK_TEST_PATH, async (request, reply) => {
      reply.header("cache-control", "no-store");
      if (!Buffer.isBuffer(request.body)) {
        throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["body"] });
      }
      const rawBody = request.body;
      if (!verifyWebhookSignature(rawBody, request.headers[WEBHOOK_SIGNATURE_HEADER], harness.signingSecret)) {
        throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "INVALID_SIGNATURE" });
      }
      const envelope = parseVerifiedEnvelope(rawBody);
      const payloadHash = createHash("sha256").update(rawBody).digest("hex");
      const result = await database.withTenant(harness.tenantId, (tx) =>
        recordWebhookEventOnce(tx, {
          tenantId: harness.tenantId,
          provider: harness.provider,
          eventId: envelope.eventId,
          eventType: envelope.eventType,
          payloadHash,
          payload: envelope.data,
        }),
      );
      return reply.code(200).send(result);
    });
    done();
  });
}
