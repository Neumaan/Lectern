import { parseClerkAccountEvent, verifyClerkWebhook } from "@acme/auth";
import { stopRenewalForDisabledAccount, type BillingSettings } from "@acme/billing";
import { applyClerkAccountStatus, recordWebhookEventOnce, type Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import type { FastifyBaseLogger, FastifyInstance, RawServerDefault } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import {
  assertValidWebhookSignature,
  parseRawJsonBody,
  registerRawJsonPost,
  sha256Hex,
  throwInvalidWebhookEvent,
  type SignedWebhookOptions,
} from "./webhook-raw-body.ts";

const clerkStatusRowSchema = z.object({
  status: z.enum(["active", "disabled"]),
  clerk_status_event_at: z.coerce.number().int().nullable(),
  clerk_status_updated_at: z.coerce.number().int().nullable(),
  clerk_deleted: z.boolean(),
});

type ClerkActionableEvent = Extract<
  ReturnType<typeof parseClerkAccountEvent>,
  { eventType: "user.updated" | "user.deleted" }
>;

type AccountBanConfig = Pick<BillingSettings, "dodo" | "purchaseSync">;

function didClerkDisableApply(
  row: z.infer<typeof clerkStatusRowSchema> | undefined,
  event: { eventType: "user.updated" | "user.deleted"; timestamp: number; updatedAt: number },
): boolean {
  if (row === undefined || row.status !== "disabled") return false;
  return (
    row.clerk_deleted === (event.eventType === "user.deleted") &&
    row.clerk_status_event_at === event.timestamp &&
    row.clerk_status_updated_at === event.updatedAt
  );
}

async function applyClerkEvent(params: {
  database: Database;
  tenantId: TenantId;
  eventId: string;
  body: Buffer;
  event: ClerkActionableEvent;
}): Promise<boolean> {
  const { database, tenantId, eventId, body, event } = params;
  let replayedEvent = false;
  await database.withTenant(tenantId, async (tx) => {
    const { replayed } = await recordWebhookEventOnce(tx, {
      tenantId,
      provider: "clerk",
      eventId,
      eventType: event.eventType,
      payloadHash: sha256Hex(body),
      payload: { status: event.status, timestamp: event.timestamp },
    });
    replayedEvent = replayed;
    if (!replayed) await applyClerkAccountStatus(tx, event);
  });
  return replayedEvent;
}

async function maybeStopBannedRenewal(params: {
  database: Database;
  accountBan: AccountBanConfig | undefined;
  event: ClerkActionableEvent;
  logger: FastifyBaseLogger;
}): Promise<void> {
  const { database, accountBan, event, logger } = params;
  const shouldStop = event.eventType === "user.deleted" || event.status === "disabled";
  if (!shouldStop || accountBan === undefined) return;
  const account = await database.resolveAccount({ provider: "clerk", subject: event.subject });
  if (account === undefined) return;
  const [statusRow] = await database.withTenant(account.tenantId, (tx) =>
    tx.execute(
      `SELECT status, clerk_status_event_at, clerk_status_updated_at, clerk_deleted
        FROM app.users
        WHERE id = $1
        LIMIT 1`,
      [account.userId],
    ),
  );
  const parsedRow = statusRow === undefined ? undefined : clerkStatusRowSchema.parse(statusRow);
  if (!didClerkDisableApply(parsedRow, event)) return;
  await stopRenewalForDisabledAccount(
    { database, dodo: accountBan.dodo, deadlineMs: accountBan.purchaseSync.deadlineMs, logger },
    account.tenantId,
  );
}

export type ClerkWebhookOptions = SignedWebhookOptions & {
  accountBan?: AccountBanConfig | undefined;
};

export function registerClerkWebhookRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse, TLogger>,
  database: Database,
  { tenantId, signingSecret, toleranceSeconds, now = Date.now, accountBan }: ClerkWebhookOptions,
): void {
  registerRawJsonPost(api, "/webhooks/clerk", async (body, request, reply) => {
    const rawEventId = await verifyClerkWebhook(body, request.headers, {
      signingSecret,
      toleranceSeconds,
      nowMs: now(),
    });
    const eventId = assertValidWebhookSignature(rawEventId);
    const event = parseClerkAccountEvent(parseRawJsonBody(body));
    if (event.kind === "invalid") throwInvalidWebhookEvent();
    if (event.kind === "ignored") return reply.code(204).send();
    const replayedEvent = await applyClerkEvent({ database, tenantId, eventId, body, event });
    if (!replayedEvent) {
      await maybeStopBannedRenewal({ database, accountBan, event, logger: request.log });
    }
    return reply.code(204).send();
  });
}
