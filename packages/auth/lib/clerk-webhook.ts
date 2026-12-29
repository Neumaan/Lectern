import { z } from "zod";
import { providerSubjectSchema } from "./workspace-session.ts";

const secretPrefix = "whsec_";
const base64 = z.base64().min(4);
export const clerkWebhookSigningSecretSchema = z
  .string()
  .startsWith(secretPrefix)
  .refine((secret) => base64.safeParse(secret.slice(secretPrefix.length)).success);

const svixHeaders = z.object({
  "svix-id": z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u),
  "svix-timestamp": z.string().regex(/^\d{1,15}$/u),
  "svix-signature": z.string(),
});

/** Verify the original body bytes and return the signed Svix message ID for deduplication. */
export async function verifyClerkWebhook(
  body: Uint8Array,
  headers: unknown,
  { signingSecret, toleranceSeconds, nowMs }: { signingSecret: string; toleranceSeconds: number; nowMs: number },
) {
  const parsed = svixHeaders.safeParse(headers);
  if (!parsed.success) return undefined;
  const { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": signatures } = parsed.data;
  if (Math.abs(Math.floor(nowMs / 1_000) - Number(timestamp)) > toleranceSeconds) return undefined;

  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), body]);
  const keyBytes = Buffer.from(signingSecret.slice(secretPrefix.length), "base64");
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const signature of signatures.split(" ")) {
    if (/^v1,[A-Za-z0-9+/]{43}=$/u.test(signature)) {
      const bytes = Buffer.from(signature.slice(3), "base64");
      if (await crypto.subtle.verify("HMAC", key, bytes, signed)) return id;
    }
  }
  return undefined;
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
