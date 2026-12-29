import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { clerkWebhookSigningSecretSchema, parseClerkAccountEvent, verifyClerkWebhook } from "../../index.ts";

const keyBytes = Buffer.from("Synthetic package webhook signing key");
const signingSecret = `whsec_${keyBytes.toString("base64")}`;
const sentAtSeconds = 1_766_000_000;
const toleranceSeconds = 300;
const body = new TextEncoder().encode('{"type":"user.deleted"}');

function signedHeaders(id: string, timestamp: number, signed: Uint8Array = body) {
  const mac = createHmac("sha256", keyBytes);
  mac.update(`${id}.${timestamp}.`);
  mac.update(signed);
  return { "svix-id": id, "svix-timestamp": String(timestamp), "svix-signature": `v1,${mac.digest("base64")}` };
}

test("accepts only a whsec_ signing secret with a base64 key", () => {
  expect(clerkWebhookSigningSecretSchema.parse(signingSecret)).toBe(signingSecret);
  for (const secret of ["c2VjcmV0", "whsec_", "whsec_not base64!", "sk_test_c2VjcmV0"]) {
    expect(clerkWebhookSigningSecretSchema.safeParse(secret).success).toBe(false);
  }
});

test("returns the signed message ID for the original body bytes within the timestamp tolerance", async () => {
  const nowMs = sentAtSeconds * 1_000;
  const verify = (headers: unknown, signed = body, tolerance = toleranceSeconds) =>
    verifyClerkWebhook(signed, headers, { signingSecret, toleranceSeconds: tolerance, nowMs });
  expect(await verify(signedHeaders("msg_ok", sentAtSeconds))).toBe("msg_ok");
  expect(await verify(signedHeaders("msg_early", sentAtSeconds - 300))).toBe("msg_early");
  expect(await verify(signedHeaders("msg_late", sentAtSeconds + 300))).toBe("msg_late");
  expect(await verify(signedHeaders("msg_stale", sentAtSeconds - 301))).toBeUndefined();
  expect(await verify(signedHeaders("msg_future", sentAtSeconds + 301))).toBeUndefined();
  expect(await verify(signedHeaders("msg_narrow", sentAtSeconds - 61), body, 60)).toBeUndefined();
  const tampered = new TextEncoder().encode('{"type":"user.deleted" }');
  expect(await verify(signedHeaders("msg_body", sentAtSeconds), tampered)).toBeUndefined();
});

test("checks every v1 signature in the header and ignores other versions and malformed entries", async () => {
  const valid = signedHeaders("msg_rotated", sentAtSeconds);
  const other = signedHeaders("msg_other", sentAtSeconds)["svix-signature"];
  const verify = (signature: string) =>
    verifyClerkWebhook(
      body,
      { ...valid, "svix-signature": signature },
      { signingSecret, toleranceSeconds, nowMs: sentAtSeconds * 1_000 },
    );
  expect(await verify(`v2,ignored ${other} ${valid["svix-signature"]}`)).toBe("msg_rotated");
  expect(await verify(`${other} v1,short=`)).toBeUndefined();
  expect(await verify(valid["svix-signature"].replace("v1,", "v2,"))).toBeUndefined();
});

test("rejects missing or malformed Svix headers before checking a signature", async () => {
  const valid = signedHeaders("msg_headers", sentAtSeconds);
  const nowMs = sentAtSeconds * 1_000;
  for (const headers of [
    undefined,
    { "svix-id": "msg_headers", "svix-timestamp": valid["svix-timestamp"] },
    { ...valid, "svix-id": "msg/../headers" },
    { ...valid, "svix-id": "m".repeat(129) },
    { ...valid, "svix-timestamp": "17660e5" },
  ]) {
    expect(await verifyClerkWebhook(body, headers, { signingSecret, toleranceSeconds, nowMs })).toBeUndefined();
  }
});

test("maps user updates and deletions to account status changes", () => {
  const updated = {
    type: "user.updated",
    timestamp: 1_000,
    data: { id: "user_a", banned: false, updated_at: 900 },
  };
  expect(parseClerkAccountEvent(updated)).toEqual({
    kind: "account",
    eventType: "user.updated",
    subject: "user_a",
    timestamp: 1_000,
    updatedAt: 900,
    status: "active",
  });
  expect(parseClerkAccountEvent({ ...updated, data: { id: "user_a", banned: true } })).toMatchObject({
    updatedAt: 1_000,
    status: "disabled",
  });
  expect(parseClerkAccountEvent({ type: "user.deleted", timestamp: 2_000, data: { id: "user_b" } })).toEqual({
    kind: "account",
    eventType: "user.deleted",
    subject: "user_b",
    timestamp: 2_000,
    updatedAt: 2_000,
    status: "disabled",
  });
});

test("ignores other event types and rejects account events that break the schema", () => {
  expect(parseClerkAccountEvent({ type: "session.created", data: {} })).toEqual({ kind: "ignored" });
  for (const input of [
    null,
    { type: "" },
    { timestamp: 1_000, data: { id: "user_a" } },
    { type: "user.updated", timestamp: 1_000, data: { id: "user_a" } },
    { type: "user.deleted", timestamp: -1, data: { id: "user_a" } },
    { type: "user.deleted", timestamp: 1_000, data: { id: "" } },
  ]) {
    expect(parseClerkAccountEvent(input)).toEqual({ kind: "invalid" });
  }
});
