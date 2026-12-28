import { createHmac } from "node:crypto";
import { defaultProductSettings } from "@acme/config";
import { listWebhookEvents } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { loadApiStartup } from "./api-startup.ts";
import { createApi } from "./index.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const now = 1_765_000_000_000;
const subject = "user_webhook_test";
const secretBytes = Buffer.from("Synthetic Clerk webhook test key");

function delivery(id: string, payload: string, timestamp = now / 1_000) {
  const signature = createHmac("sha256", secretBytes).update(`${id}.${timestamp}.${payload}`).digest("base64");
  return {
    method: "POST" as const,
    url: "/webhooks/clerk",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": String(timestamp),
      "svix-signature": `v2,ignored v1,${signature}`,
    },
    payload,
  };
}

function event(type: string, timestamp: number, data: Record<string, unknown>) {
  return JSON.stringify({ type, timestamp, object: "event", data: { id: subject, ...data } }, null, 2);
}

test("requires an Operations tenant and validates a configured signing secret", () => {
  const env = { APP_PROFILE: "local", CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${secretBytes.toString("base64")}` };
  expect(() => loadApiStartup(env)).toThrow("OPERATIONS_TENANT_ID");
  expect(() =>
    loadApiStartup({ ...env, OPERATIONS_TENANT_ID: tenantId, CLERK_WEBHOOK_SIGNING_SECRET: "invalid" }),
  ).toThrow("CLERK_WEBHOOK_SIGNING_SECRET");
});

test("syncs Clerk account status through signed deliveries in the Operations tenant", async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const { options } = loadApiStartup({
    APP_PROFILE: "local",
    OPERATIONS_TENANT_ID: tenantId,
    CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${secretBytes.toString("base64")}`,
  });
  const configured = options.clerkWebhook;
  const api = createApi(undefined, {
    ...options,
    database,
    clerkWebhook: configured && { ...configured, now: () => now },
  });
  onTestFinished(() => api.close());
  const account = await database.provisionAccount({
    provider: "clerk",
    subject,
    settings: defaultProductSettings,
    now: new Date(now),
  });
  const status = () => database.withTenant(account.tenantId, (tx) => tx.execute("SELECT status FROM app.users"));
  const events = () => database.withTenant(tenantId, (tx) => listWebhookEvents(tx, tenantId, "clerk"));

  const ban = event("user.updated", now - 4, {
    banned: true,
    updated_at: now - 40,
    email_addresses: ["test@example.com"],
  });
  expect((await api.inject({ ...delivery("msg_ban", ban), payload: `${ban} ` })).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_ban", ban, now / 1_000 - 301))).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_ban", ban, now / 1_000 + 301))).statusCode).toBe(403);
  expect((await api.inject(delivery("msg_invalid", event("user.updated", now, {})))).statusCode).toBe(400);
  expect(
    (await api.inject(delivery("msg_ignored", event("user.created", now, { banned: true })))).statusCode,
  ).toBe(204);
  expect(await events()).toEqual([]);
  expect(await status()).toEqual([{ status: "active" }]);

  expect((await api.inject(delivery("msg_ban", ban))).statusCode).toBe(204);
  expect(await status()).toEqual([{ status: "disabled" }]);
  const unban = event("user.updated", now - 2, { banned: false, updated_at: now - 20 });
  expect((await api.inject(delivery("msg_unban", unban))).statusCode).toBe(204);
  expect((await api.inject(delivery("msg_ban", ban))).statusCode).toBe(204);
  expect(
    (
      await api.inject(
        delivery("msg_late", event("user.updated", now - 1, { banned: true, updated_at: now - 30 })),
      )
    ).statusCode,
  ).toBe(204);
  expect(await status()).toEqual([{ status: "active" }]);

  expect(
    (await api.inject(delivery("msg_delete", event("user.deleted", now - 1, { deleted: true })))).statusCode,
  ).toBe(204);
  expect(
    (await api.inject(delivery("msg_late_unban", event("user.updated", now, { banned: false })))).statusCode,
  ).toBe(204);
  expect(await status()).toEqual([{ status: "disabled" }]);
  const recorded = await events();
  expect(recorded.map(({ eventId }) => eventId).sort()).toEqual([
    "msg_ban",
    "msg_delete",
    "msg_late",
    "msg_late_unban",
    "msg_unban",
  ]);
  expect(recorded.find(({ eventId }) => eventId === "msg_ban")?.payload).toEqual({
    status: "disabled",
    timestamp: now - 4,
  });
  expect(
    await database.withTenant(account.tenantId, (tx) => listWebhookEvents(tx, account.tenantId, "clerk")),
  ).toEqual([]);
}, 30_000);
