import { z } from "zod";

const secretPrefix = "whsec_";
const base64 = z.base64().min(4);
const keyOf = (secret: string) => (secret.startsWith(secretPrefix) ? secret.slice(secretPrefix.length) : secret);

/** A Standard Webhooks signing key in base64. Providers show it with or without its `whsec_` prefix. */
export const webhookSigningSecretSchema = z.string().refine((secret) => base64.safeParse(keyOf(secret)).success);

const signedHeaders = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u),
  timestamp: z.string().regex(/^\d{1,15}$/u),
  signature: z.string(),
});

export type WebhookVerification = {
  signingSecret: string;
  /** How far the signed timestamp may be from `nowMs`. */
  toleranceSeconds: number;
  nowMs: number;
};

/**
 * Verifies the original body bytes and returns the signed message ID for deduplication. The provider names its own
 * headers, so the caller reads them.
 * Source: https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md
 */
export async function verifyStandardWebhook(
  body: Uint8Array,
  headers: { id: unknown; timestamp: unknown; signature: unknown },
  { signingSecret, toleranceSeconds, nowMs }: WebhookVerification,
): Promise<string | undefined> {
  const parsed = signedHeaders.safeParse(headers);
  if (!parsed.success) return undefined;
  const { id, timestamp, signature: signatures } = parsed.data;
  if (Math.abs(Math.floor(nowMs / 1_000) - Number(timestamp)) > toleranceSeconds) return undefined;

  const signed = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), body]);
  const keyBytes = Buffer.from(keyOf(signingSecret), "base64");
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const signature of signatures.split(" ")) {
    if (/^v1,[A-Za-z0-9+/]{43}=$/u.test(signature)) {
      const bytes = Buffer.from(signature.slice(3), "base64");
      if (await crypto.subtle.verify("HMAC", key, bytes, signed)) return id;
    }
  }
  return undefined;
}
