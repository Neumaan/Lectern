import { listWebhookEvents } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { WEBHOOK_SIGNATURE_HEADER, WEBHOOK_TEST_PATH, signWebhookPayload } from "./webhook-routes.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const signingSecret = "whsec_local_fixture_secret_for_tests_only";
const provider = "fixture-provider";

async function setupWebhookApi() {
  const database = await createMigratedPgliteDatabase();
  const api = createApi(undefined, {
    database,
    webhookHarness: { enabled: true, provider, tenantId, signingSecret },
  });
  onTestFinished(() => api.close());
  return { api, database };
}

test("verifies signature over original bytes, persists once on replay, and preserves first result", async () => {
  const { api, database } = await setupWebhookApi();
  // Non-canonical whitespace ensures signature checks exact wire bytes, not re-serialized JSON.
  const rawFixture =
    '{\n  "eventId": "evt_fixture_001",\n  "eventType": "invoice.paid",\n  "data": { "cents": 2400 }\n}';
  const signature = signWebhookPayload(rawFixture, signingSecret);
  const send = (body: string, sig: string) =>
    api.inject({
      method: "POST",
      url: WEBHOOK_TEST_PATH,
      headers: { "content-type": "application/json", [WEBHOOK_SIGNATURE_HEADER]: sig },
      payload: body,
    });

  const [first, concurrent] = await Promise.all([send(rawFixture, signature), send(rawFixture, signature)]);
  expect([first.statusCode, concurrent.statusCode]).toEqual([200, 200]);
  const responseSchema = z.object({ replayed: z.boolean(), eventId: z.string() });
  const results = [responseSchema.parse(first.json()), responseSchema.parse(concurrent.json())];
  expect(results.map((item) => item.eventId)).toEqual(["evt_fixture_001", "evt_fixture_001"]);
  expect(results.map((item) => item.replayed).sort((a, b) => Number(a) - Number(b))).toEqual([false, true]);

  const reserialized = JSON.stringify(JSON.parse(rawFixture));
  expect((await send(reserialized, signature)).statusCode).toBe(403);
  const conflict = await send(reserialized, signWebhookPayload(reserialized, signingSecret));
  expect(conflict.statusCode).toBe(409);

  const stored = await database.withTenant(tenantId, (tx) => listWebhookEvents(tx, tenantId, provider));
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ eventId: "evt_fixture_001", eventType: "invoice.paid", status: "accepted" });
}, 30_000);

test("leaves zero durable effects for invalid signatures or signed invalid payloads", async () => {
  const { api, database } = await setupWebhookApi();
  const validPayload = JSON.stringify({ eventId: "evt_bad", eventType: "test.event", data: {} });
  const badSig = await api.inject({
    method: "POST",
    url: WEBHOOK_TEST_PATH,
    headers: {
      "content-type": "application/json",
      [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(validPayload, "wrong-secret"),
      "x-request-id": "req-wh-bad-sig",
    },
    payload: validPayload,
  });
  expect([badSig.statusCode, badSig.json()]).toEqual([
    403,
    expect.objectContaining({ code: "FORBIDDEN", requestId: "req-wh-bad-sig" }),
  ]);

  const invalidPayload = JSON.stringify({ eventId: "", eventType: "test.event", extra: true });
  const badBody = await api.inject({
    method: "POST",
    url: WEBHOOK_TEST_PATH,
    headers: {
      "content-type": "application/json",
      [WEBHOOK_SIGNATURE_HEADER]: signWebhookPayload(invalidPayload, signingSecret),
      "x-request-id": "req-wh-bad-body",
    },
    payload: invalidPayload,
  });
  expect([badBody.statusCode, badBody.json()]).toEqual([
    400,
    expect.objectContaining({ code: "VALIDATION_ERROR", requestId: "req-wh-bad-body" }),
  ]);

  const stored = await database.withTenant(tenantId, (tx) => listWebhookEvents(tx, tenantId, provider));
  expect(stored).toHaveLength(0);
}, 30_000);

test("keeps webhook test route disabled unless explicitly enabled", async () => {
  const api = createApi();
  try {
    expect((await api.inject({ method: "POST", url: WEBHOOK_TEST_PATH, payload: {} })).statusCode).toBe(404);
  } finally {
    await api.close();
  }
});
