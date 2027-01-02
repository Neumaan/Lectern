import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { verifyStandardWebhook, webhookSigningSecretSchema } from "../../index.ts";

const key = Buffer.from("Synthetic standard webhook key").toString("base64");
const sentAt = 1_766_000_000;
const body = new TextEncoder().encode('{"type":"payment.succeeded"}');

function headersFor(id: string, signed: Uint8Array = body) {
  const mac = createHmac("sha256", Buffer.from(key, "base64")).update(`${id}.${sentAt}.`).update(signed);
  return { id, timestamp: String(sentAt), signature: `v1,${mac.digest("base64")}` };
}

test("a signing key is accepted with and without its prefix, and must be base64", async () => {
  for (const signingSecret of [key, `whsec_${key}`]) {
    expect(webhookSigningSecretSchema.parse(signingSecret)).toBe(signingSecret);
    const verification = { signingSecret, toleranceSeconds: 300, nowMs: sentAt * 1_000 };
    expect(await verifyStandardWebhook(body, headersFor("msg_1"), verification)).toBe("msg_1");
  }
  for (const secret of ["", "whsec_", "not base64!"]) {
    expect(webhookSigningSecretSchema.safeParse(secret).success).toBe(false);
  }
});

test("another key, a changed body, an old time and a missing header are refused", async () => {
  const verification = { signingSecret: key, toleranceSeconds: 300, nowMs: sentAt * 1_000 };
  const other = { ...verification, signingSecret: Buffer.from("Another key entirely").toString("base64") };
  const headers = headersFor("msg_1");
  expect(await verifyStandardWebhook(body, headers, other)).toBeUndefined();
  const changed = new TextEncoder().encode('{"type":"payment.failed"}');
  expect(await verifyStandardWebhook(changed, headers, verification)).toBeUndefined();
  const later = { ...verification, nowMs: (sentAt + 301) * 1_000 };
  expect(await verifyStandardWebhook(body, headers, later)).toBeUndefined();
  expect(await verifyStandardWebhook(body, { ...headers, id: undefined }, verification)).toBeUndefined();
  expect(await verifyStandardWebhook(body, { ...headers, id: "msg_2" }, verification)).toBeUndefined();
});
