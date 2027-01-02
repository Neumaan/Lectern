import { z } from "zod";
import {
  verifyStandardWebhook,
  webhookSigningSecretSchema,
  type WebhookVerification,
} from "./standard-webhook.ts";
import { providerSubjectSchema } from "./workspace-session.ts";

export const clerkWebhookSigningSecretSchema = webhookSigningSecretSchema.startsWith("whsec_");

const svixHeaders = z.object({
  "svix-id": z.unknown(),
  "svix-timestamp": z.unknown(),
  "svix-signature": z.unknown(),
});

/** Verify the original body bytes and return the signed Svix message ID for deduplication. */
export async function verifyClerkWebhook(body: Uint8Array, headers: unknown, verification: WebhookVerification) {
  const parsed = svixHeaders.safeParse(headers);
  if (!parsed.success) return undefined;
  const { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": signature } = parsed.data;
  return verifyStandardWebhook(body, { id, timestamp, signature }, verification);
}

const eventType = z.object({ type: z.string().min(1) });
const timestamp = z.number().int().nonnegative();
const user = z.object({ id: providerSubjectSchema });
const accountEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("user.updated"),
    timestamp,
    data: user.extend({ banned: z.boolean(), updated_at: timestamp.optional() }),
  }),
  z.object({ type: z.literal("user.deleted"), timestamp, data: user }),
]);

export function parseClerkAccountEvent(input: unknown) {
  const envelope = eventType.safeParse(input);
  if (!envelope.success) return { kind: "invalid" } as const;
  if (envelope.data.type !== "user.updated" && envelope.data.type !== "user.deleted")
    return { kind: "ignored" } as const;
  const parsed = accountEvent.safeParse(input);
  if (!parsed.success) return { kind: "invalid" } as const;
  const event = parsed.data;
  return {
    kind: "account",
    eventType: event.type,
    subject: event.data.id,
    timestamp: event.timestamp,
    updatedAt: event.type === "user.updated" ? (event.data.updated_at ?? event.timestamp) : event.timestamp,
    status: event.type === "user.deleted" || event.data.banned ? "disabled" : "active",
  } as const;
}
