import { privateSessionExchangePath } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import { listStaffPermissions, type Database, type DatabasePool } from "@acme/db";
import { tenantIdSchema, type UserId } from "@acme/ids";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import {
  changeFixtureStaffGrants,
  changeStaffViaCli,
  createLogCapture,
  createMigratedAppDatabase,
  createSentryCapture,
  createTwoAccountRpcApi,
  exchangeBrowserSession,
  injectPrivateRpc,
  resolveFixtureUserId,
  staffClerkFixture,
  withOwnerRole,
} from "./helpers.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000e1");
const grantedAt = new Date("2026-12-28T12:00:00.000Z");
const revokedAt = new Date("2026-12-28T12:01:00.000Z");
const requestId = "f5c16818-af40-4d52-b948-1e0dd9e31efc";

const currentRole = async (pool: DatabasePool) =>
  (await pool.query<{ role: string }>("SELECT current_user AS role")).rows;

const readStaffRecords = (pool: DatabasePool, database: Database, userId: UserId) =>
  withOwnerRole(pool, () =>
    database.withTenant(operationsTenantId, async (tx) => ({
      permissions: await listStaffPermissions(tx, userId),
      audit: await tx.execute(
        "SELECT action, permission, reason, changed_at FROM app.staff_grant_audit WHERE user_id = $1 ORDER BY changed_at, permission",
        [userId],
      ),
    })),
  );

function createRequestRecorder() {
  const seen: Array<Record<string, unknown>> = [];
  const api = Fastify();
  api.post("*", async (request, reply) => {
    const { authorization, "x-trace": trace } = request.headers;
    seen.push({ url: request.url, ip: request.ip, authorization, trace, body: request.body });
    return reply.code(authorization === "Bearer refused" ? 401 : 200).send({ recorded: seen.length });
  });
  onTestFinished(() => api.close());
  return { api, seen };
}

test("runs as the runtime role and switches to the owner only inside withOwnerRole", async () => {
  const { pool } = await createMigratedAppDatabase();
  expect(await currentRole(pool)).toEqual([{ role: "slides_app" }]);
  expect(await withOwnerRole(pool, () => currentRole(pool))).toEqual([{ role: "postgres" }]);
  await expect(withOwnerRole(pool, () => Promise.reject(new Error("owner step failed")))).rejects.toThrow(
    "owner step failed",
  );
  expect(await currentRole(pool)).toEqual([{ role: "slides_app" }]);
}, 30_000);

test("grants with the fixture helper, revokes through the staff CLI, and audits both at injected times", async () => {
  const { pool, database } = await createMigratedAppDatabase();
  const subject = "user_helpers_staff";
  await expect(resolveFixtureUserId(database, subject)).rejects.toThrow("The fixture account was not provisioned");
  const account = await database.provisionAccount({
    provider: "clerk",
    subject,
    settings: defaultProductSettings,
    now: grantedAt,
  });
  const userId = await resolveFixtureUserId(database, subject);
  expect(userId).toBe(account.userId);
  const target = { pool, database, operationsTenantId, userId };
  const permissions = ["config:history", "config:publish"] as const;
  await changeFixtureStaffGrants({
    ...target,
    action: "grant",
    permissions,
    reason: "Helper grant",
    now: grantedAt,
  });
  await changeStaffViaCli({
    ...target,
    action: "revoke",
    permissions: ["config:publish"],
    reason: "Helper revoke",
    now: () => revokedAt,
  });
  const stored = await readStaffRecords(pool, database, userId);
  expect(stored).toEqual({
    permissions: ["config:history"],
    audit: [
      { action: "grant", permission: "config:history", reason: "Helper grant", changed_at: grantedAt },
      { action: "grant", permission: "config:publish", reason: "Helper grant", changed_at: grantedAt },
      { action: "revoke", permission: "config:publish", reason: "Helper revoke", changed_at: revokedAt },
    ],
  });
}, 30_000);

test("captures each structured log line from the shared logger", () => {
  const { logger, logs } = createLogCapture();
  logger.info({ requestId }, "helper log line");
  logger.warn("second helper line");
  expect(logs).toHaveLength(2);
  expect(logs[0]).toContain(`"requestId":"${requestId}","msg":"helper log line"`);
  expect(logs[1]).toContain('"level":40');
});

test("delivers a server-failure envelope to the local Sentry ingest and ignores client errors", async () => {
  const warnings: string[] = [];
  const { sentry, envelopes } = await createSentryCapture(warnings);
  sentry.capture(requestId, 404);
  sentry.capture(requestId, 503);
  await sentry.close();
  expect(envelopes).toHaveLength(1);
  expect(envelopes[0]).toContain('"message":"HTTP 503"');
  expect(envelopes[0]).toContain(`"request_id":"${requestId}"`);
  expect(warnings).toEqual([]);
});

test("sends session exchanges and private RPC calls with the bearer token, headers and oRPC body", async () => {
  const { api, seen } = createRequestRecorder();
  const extra = { remoteAddress: "203.0.113.9", headers: { "x-trace": "exchange" } };
  expect((await exchangeBrowserSession(api, "browser-token", extra)).json()).toEqual({ recorded: 1 });
  await injectPrivateRpc(api, {
    url: "/private/rpc/probe",
    token: "workspace-token",
    input: { theme: "dark" },
    headers: { "x-trace": "rpc" },
  });
  await injectPrivateRpc(api, { url: "/private/rpc/anonymous" });
  expect(seen).toEqual([
    {
      url: privateSessionExchangePath,
      ip: "203.0.113.9",
      authorization: "Bearer browser-token",
      trace: "exchange",
      body: undefined,
    },
    {
      url: "/private/rpc/probe",
      ip: "127.0.0.1",
      authorization: "Bearer workspace-token",
      trace: "rpc",
      body: { json: { theme: "dark" } },
    },
    { url: "/private/rpc/anonymous", ip: "127.0.0.1", authorization: undefined, trace: undefined, body: {} },
  ]);
  await expect(exchangeBrowserSession(api, "refused")).rejects.toThrow("expected 401 to be 200");
});

test("provisions two separate accounts through real session exchanges", async () => {
  const issuedAt = Date.parse("2026-12-28T10:00:00.000Z");
  const first = staffClerkFixture(origin, issuedAt, "helpera");
  const second = staffClerkFixture(origin, issuedAt, "helperb", 3);
  expect([first.subject, second.subject]).toEqual(["user_helpera", "user_helperb"]);
  const { database, firstAccount, secondAccount } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
  });
  expect(await resolveFixtureUserId(database, first.subject)).toBe(firstAccount.userId);
  expect(await resolveFixtureUserId(database, second.subject)).toBe(secondAccount.userId);
  expect(firstAccount.userId).not.toBe(secondAccount.userId);
  expect(firstAccount.tenantId).not.toBe(secondAccount.tenantId);
}, 30_000);
