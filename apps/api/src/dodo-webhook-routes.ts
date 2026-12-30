import { verifyStandardWebhook } from "@acme/auth";
import { createOperations, parseDodoWebhookEvent, type BillingSettings } from "@acme/billing";
import type { Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BillingNotices } from "./billing-notices.ts";
import { parseRawJsonBody, registerRawJsonPost, sha256Hex } from "./webhook-raw-body.ts";

export type DodoWebhookOptions = {
  tenantId: TenantId;
  signingSecret: string;
  /** How far the signed timestamp may be from this clock. */
  toleranceSeconds: number;
  now?: () => number;
  billingNotices?: BillingNotices | undefined;
};

function toTarget(hint: Exclude<ReturnType<typeof parseDodoWebhookEvent>, undefined | { kind: "ignored" }>) {
  return hint.kind === "payment"
    ? ({ kind: "payment", id: hint.paymentId } as const)
    : ({ kind: "subscription", id: hint.subscriptionId } as const);
}

/**
 * Registers `POST /webhooks/dodo`. Verifies Dodo's Standard Webhooks signature over the raw bytes, discards any
 * personal data, reads Dodo's current state and commits the event with the sync result in one transaction.
 * Source: https://docs.dodopayments.com/developer-resources/webhooks.md
 */
export function registerDodoWebhookRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  database: Database,
  { tenantId, signingSecret, toleranceSeconds, now = Date.now, billingNotices }: DodoWebhookOptions,
  billing: Pick<BillingSettings, "dodo" | "purchaseSync">,
): void {
  const operations = createOperations({
    database,
    operationsTenantId: tenantId,
    dodo: billing.dodo,
    deadlineMs: billing.purchaseSync.deadlineMs,
    now: () => new Date(now()),
    ...(billingNotices ?? {}),
  });
  registerRawJsonPost(api, "/webhooks/dodo", async (body, request, reply) => {
    const headers = {
      id: request.headers["webhook-id"],
      timestamp: request.headers["webhook-timestamp"],
      signature: request.headers["webhook-signature"],
    };
    const eventId = await verifyStandardWebhook(body, headers, { signingSecret, toleranceSeconds, nowMs: now() });
    if (eventId === undefined) throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "INVALID_SIGNATURE" });
    const hint = parseDodoWebhookEvent(parseRawJsonBody(body));
    if (hint === undefined) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["event"] });
    if (hint.kind === "ignored") return reply.code(204).send();
    await operations.syncPurchase(toTarget(hint), {
      eventId,
      eventType: hint.eventType,
      payloadHash: sha256Hex(body),
    });
    return reply.code(204).send();
  });
}
