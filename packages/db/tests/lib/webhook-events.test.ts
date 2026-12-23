import { createHash } from "node:crypto";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { WebhookConflictFailure, listWebhookEvents, recordWebhookEventOnce, type Database } from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000b2");
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function setupDb(): Promise<Database> {
  const db = await createMigratedPgliteDatabase();
  onTestFinished(() => db.close());
  return db;
}

test("records a verified webhook event once across concurrent replays and rejects mismatched payload", async () => {
  const db = await setupDb();
  const payload = { amountMinor: 1200 };
  const payloadHash = sha256('{"eventId":"evt-1","eventType":"test.ping","data":{"amountMinor":1200}}');
  const deliver = (hash = payloadHash) =>
    db.withTenant(tenantA, (tx) =>
      recordWebhookEventOnce(tx, {
        tenantId: tenantA,
        provider: "fixture",
        eventId: "evt-1",
        eventType: "test.ping",
        payloadHash: hash,
        payload,
      }),
    );

  const [first, duplicate] = await Promise.all([deliver(), deliver()]);
  expect([first.status, duplicate.status]).toEqual(["accepted", "accepted"]);
  expect([first.replayed, duplicate.replayed].sort((a, b) => Number(a) - Number(b))).toEqual([false, true]);
  expect(first.receivedAt).toBe(duplicate.receivedAt);

  await expect(deliver(sha256("different-bytes"))).rejects.toBeInstanceOf(WebhookConflictFailure);

  const tenantARows = await db.withTenant(tenantA, (tx) => listWebhookEvents(tx, tenantA, "fixture"));
  const tenantBRows = await db.withTenant(tenantB, (tx) => listWebhookEvents(tx, tenantB, "fixture"));
  expect(tenantARows).toHaveLength(1);
  expect(tenantARows[0]).toMatchObject({ eventId: "evt-1", eventType: "test.ping", payloadHash, payload });
  expect(tenantBRows).toHaveLength(0);
}, 30_000);
