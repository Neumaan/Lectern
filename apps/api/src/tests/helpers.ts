import { Writable } from "node:stream";
import { isPrivateRpcWritePath, privateAccessErrors, privateSessionExchangePath } from "@acme/api-contract";
import type { ConfigPermission } from "@acme/authz";
import type { BillingSettings } from "@acme/billing";
import { changeStaffGrant, createDatabase, parseAppDatabaseEnv, type Database, type DatabasePool } from "@acme/db";
import type { TenantId, UserId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { expect, onTestFinished } from "vitest";
import { runStaffCli } from "../../../../tooling/db/staff-cli.ts";
import { createLocalHttpServerHarness, readRequestBody } from "../../../../tests/fakes/local-http-server.ts";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  createClerkWorkspaceAuth,
  type AccountDirectory,
  type StaffMembershipCheck,
  type WorkspaceAuth,
} from "@acme/auth";
import type { ProductSettings } from "@acme/config";
import { createApi } from "../index.ts";
import { loadOutboundBudgets } from "../outbound-budgets.ts";
import type { SentryReporter } from "../sentry.ts";
import { createSentryReporter } from "../sentry.ts";
import { clerkFixture, clerkFixtureProvider } from "../../../../tests/fakes/clerk.ts";

export function staffClerkFixture(origin: string, issuedAt: number, name: string, secondFactorMinutes = 0) {
  return clerkFixture(origin, "active", name, `user_${name}`, {
    fva: [5, secondFactorMinutes],
    iat: issuedAt / 1_000,
  });
}

export async function createTwoAccountRpcApi(params: {
  origin: string;
  first: ReturnType<typeof clerkFixture>;
  second: ReturnType<typeof clerkFixture>;
  productSettings: ProductSettings;
  operationsTenantId?: TenantId;
  billing?: BillingSettings;
  logger?: ReturnType<typeof createLogger>;
  sentry?: SentryReporter | undefined;
}) {
  const { database } = await createMigratedAppDatabase();
  const limits = loadOutboundBudgets({}).workspaceSession;
  const api = createApi(params.logger, {
    database,
    productSettings: params.productSettings,
    billing: params.billing,
    staffAuthorization: params.operationsTenantId && {
      operationsTenantId: params.operationsTenantId,
      ...loadOutboundBudgets({}).staffAuthorization,
    },
    workspaceOrigin: params.origin,
    ...(params.sentry === undefined ? {} : { sentry: params.sentry }),
    workspaceAuth: (accounts: AccountDirectory, isStaff?: StaffMembershipCheck): WorkspaceAuth =>
      createClerkWorkspaceAuth(
        { ...params.first.options, ...limits, isStaff, now: params.first.now },
        clerkFixtureProvider(params.first, params.second),
        accounts,
      ),
  });
  onTestFinished(() => api.close());
  await exchangeBrowserSession(api, params.first.browserToken);
  await exchangeBrowserSession(api, params.second.browserToken);
  const firstAccount = await database.resolveAccount({ provider: "clerk", subject: params.first.subject });
  const secondAccount = await database.resolveAccount({ provider: "clerk", subject: params.second.subject });
  if (!firstAccount || !secondAccount) throw new Error("Expected both fixture accounts");
  return { api, database, firstAccount, secondAccount };
}

type InjectableApi = {
  inject(options: {
    method: "GET" | "POST";
    url: string;
    remoteAddress?: string;
    headers?: Record<string, string>;
    payload?: unknown;
  }): Promise<{ statusCode: number; headers: Record<string, unknown>; body: string; json: () => unknown }>;
};

export async function expectPrivateReadGuards(
  api: InjectableApi,
  url: string,
  token: string,
  foreignTenantId: TenantId,
) {
  expect(isPrivateRpcWritePath(url)).toBe(false);
  const anonymous = await injectPrivateRpc(api, { url });
  expect([anonymous.statusCode, anonymous.json()]).toEqual([401, privateAccessErrors.unauthorized]);
  const bad = { url, token, input: { tenantId: foreignTenantId } };
  expect((await injectPrivateRpc(api, bad)).statusCode).toBe(400);
}

export async function createMigratedAppDatabase() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  return { pool, database };
}

export async function withOwnerRole<T>(pool: DatabasePool, run: () => Promise<T>): Promise<T> {
  await pool.query("RESET ROLE");
  try {
    return await run();
  } finally {
    await pool.query("SET ROLE slides_app");
  }
}

export async function exchangeBrowserSession(
  api: InjectableApi,
  browserToken: string,
  extra: { remoteAddress?: string; headers?: Record<string, string> } = {},
) {
  const response = await api.inject({
    method: "POST",
    url: privateSessionExchangePath,
    ...(extra.remoteAddress === undefined ? {} : { remoteAddress: extra.remoteAddress }),
    headers: { authorization: `Bearer ${browserToken}`, ...extra.headers },
  });
  expect(response.statusCode).toBe(200);
  return response;
}

export async function resolveFixtureUserId(database: Database, subject: string): Promise<UserId> {
  const account = await database.resolveAccount({ provider: "clerk", subject });
  if (account === undefined) throw new Error("The fixture account was not provisioned");
  return account.userId;
}

export async function changeStaffViaCli(params: {
  pool: DatabasePool;
  database: Database;
  operationsTenantId: TenantId;
  userId: UserId;
  permissions: readonly ConfigPermission[];
  reason: string;
  action?: "grant" | "revoke";
  now?: () => Date;
}) {
  const env = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: params.operationsTenantId };
  await withOwnerRole(params.pool, async () => {
    for (const permission of params.permissions) {
      await runStaffCli([params.action ?? "grant", params.userId, permission, params.reason], {
        env,
        ...(params.now === undefined ? {} : { now: params.now }),
        openDatabase: () => ({ ...params.database, close: () => Promise.resolve() }),
        write: () => {},
      });
    }
  });
}

export async function changeFixtureStaffGrants(params: {
  pool: DatabasePool;
  database: Database;
  operationsTenantId: TenantId;
  userId: UserId;
  action: "grant" | "revoke";
  permissions: readonly ConfigPermission[];
  reason: string;
  now: Date;
}) {
  await withOwnerRole(params.pool, async () => {
    await params.database.withTenant(params.operationsTenantId, async (tx) => {
      for (const permission of params.permissions) {
        await changeStaffGrant(tx, {
          userId: params.userId,
          permission,
          action: params.action,
          reason: params.reason,
          now: params.now,
        });
      }
    });
  });
}

export function createLogCapture() {
  const logs: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  return { logs, logger: createLogger(destination) };
}

export async function createSentryCapture(logs: string[]) {
  const ingest = createLocalHttpServerHarness();
  const envelopes: string[] = [];
  const origin = await ingest.start((req, res) => {
    void (async () => {
      envelopes.push(await readRequestBody(req));
      res.end();
    })();
  });
  onTestFinished(() => ingest.close());
  const sentry = createSentryReporter({
    endpoint: `${origin}/api/2/envelope/`,
    publicKey: "a".repeat(32),
    deadlineMs: 1_000,
    release: "ab".repeat(20),
    warn: (message) => logs.push(message),
  });
  return { sentry, envelopes };
}

export function injectPrivateRpc(
  api: InjectableApi,
  params: {
    url: string;
    token?: string | undefined;
    input?: object | undefined;
    headers?: Record<string, string>;
  },
) {
  return api.inject({
    method: "POST",
    url: params.url,
    headers: {
      ...(params.token === undefined ? {} : { authorization: `Bearer ${params.token}` }),
      ...params.headers,
    },
    payload: params.input === undefined ? {} : { json: params.input },
  });
}
