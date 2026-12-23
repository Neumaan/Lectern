import { ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import type { TenantTransaction } from "./database.ts";
import { WebhookConflictFailure } from "./errors.ts";
import { assertTenantContext } from "./runtime-config-store.ts";

const providerSchema = z.string().trim().min(1).max(64);
const eventIdSchema = z.string().trim().min(1).max(128);
const eventTypeSchema = z.string().trim().min(1).max(128);
const payloadHashSchema = z.string().regex(/^[0-9a-f]{64}$/u);
const isoTimestampSchema = z.union([z.date().transform((date) => date.toISOString()), z.iso.datetime()]);

const webhookEventRowSchema = z.object({
  event_id: z.string().min(1),
  event_type: z.string().min(1),
  payload_hash: z.string().length(64),
  payload: z.record(z.string(), z.unknown()),
  status: z.enum(["accepted"]),
  received_at: isoTimestampSchema,
});

export type RecordWebhookEventInput = {
  readonly tenantId: TenantId;
  readonly provider: string;
  readonly eventId: string;
  readonly eventType: string;
  readonly payloadHash: string;
  readonly payload: unknown;
};

export type WebhookEventResult = {
  readonly eventId: string;
  readonly eventType: string;
  readonly status: "accepted";
  readonly replayed: boolean;
  readonly receivedAt: string;
};

export type StoredWebhookEvent = {
  readonly eventId: string;
  readonly eventType: string;
  readonly payloadHash: string;
  readonly payload: unknown;
  readonly status: "accepted";
  readonly receivedAt: string;
};

const recordWebhookInputSchema = z.object({
  provider: providerSchema,
  eventId: eventIdSchema,
  eventType: eventTypeSchema,
  payloadHash: payloadHashSchema,
});

function toStoredEvent(row: unknown): StoredWebhookEvent {
  const parsed = webhookEventRowSchema.parse(row);
  return {
    eventId: parsed.event_id,
    eventType: parsed.event_type,
    payloadHash: parsed.payload_hash,
    payload: parsed.payload,
    status: parsed.status,
    receivedAt: parsed.received_at,
  };
}

function toWebhookResult(stored: StoredWebhookEvent, replayed: boolean): WebhookEventResult {
  return {
    eventId: stored.eventId,
    eventType: stored.eventType,
    status: stored.status,
    replayed,
    receivedAt: stored.receivedAt,
  };
}

function replayExistingEvent(existing: unknown, payloadHash: string): WebhookEventResult {
  const stored = toStoredEvent(existing);
  if (stored.payloadHash !== payloadHash) {
    throw new WebhookConflictFailure({ code: "CONFLICT", reason: "WEBHOOK_PAYLOAD_MISMATCH" });
  }
  return toWebhookResult(stored, true);
}

export async function recordWebhookEventOnce(
  tx: TenantTransaction,
  input: RecordWebhookEventInput,
): Promise<WebhookEventResult> {
  const tenantId = await assertTenantContext(tx, input.tenantId);
  const validated = recordWebhookInputSchema.safeParse(input);
  if (!validated.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["webhook"] });
  const { provider, eventId, eventType, payloadHash } = validated.data;
  await tx.execute("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
    `webhook:${tenantId}:${provider}:${eventId}`,
  ]);
  const existing = (
    await tx.execute(
      "SELECT event_id, event_type, payload_hash, payload, status, received_at FROM app.webhook_events WHERE tenant_id = $1 AND provider = $2 AND event_id = $3",
      [tenantId, provider, eventId],
    )
  )[0];
  if (existing !== undefined) return replayExistingEvent(existing, payloadHash);
  const inserted = (
    await tx.execute(
      "INSERT INTO app.webhook_events (tenant_id, provider, event_id, payload_hash, event_type, payload, status) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'accepted') RETURNING event_id, event_type, payload_hash, payload, status, received_at",
      [tenantId, provider, eventId, payloadHash, eventType, JSON.stringify(input.payload)],
    )
  )[0];
  return toWebhookResult(toStoredEvent(inserted), false);
}

export async function listWebhookEvents(
  tx: TenantTransaction,
  tenantId: TenantId,
  provider: string,
): Promise<readonly StoredWebhookEvent[]> {
  const tenant = await assertTenantContext(tx, tenantId);
  const parsedProvider = providerSchema.safeParse(provider);
  if (!parsedProvider.success) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["provider"] });
  }
  const rows = await tx.execute(
    "SELECT event_id, event_type, payload_hash, payload, status, received_at FROM app.webhook_events WHERE tenant_id = $1 AND provider = $2 ORDER BY received_at ASC, event_id ASC",
    [tenant, parsedProvider.data],
  );
  return rows.map(toStoredEvent);
}
