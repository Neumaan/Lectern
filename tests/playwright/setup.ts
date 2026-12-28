import { runStack } from "../../tooling/stack/stack.ts";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { privateSessionExchangePath } from "@acme/api-contract";
import { defaultLimits, defaultProductSettings, limitsFor } from "@acme/config";
import { tenantIdSchema } from "@acme/ids";
import { localStack } from "@acme/local-stack";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { clerkFixture, clerkFixtureProvider } from "../fakes/clerk.ts";
import { newCustomerSession } from "../fakes/clerk-sign-up.ts";
import { createApi } from "../../apps/api/src/index.ts";
import { initializePublicCopy } from "../../apps/api/src/public-settings-store.ts";
import { runStaffCli } from "../../tooling/db/staff-cli.ts";
import { createMigratedPgliteDatabase } from "../fakes/runtime-config-harness.ts";
import { z } from "zod";

type StackStarter = (mode: "dev" | "start", ready: () => void, cancellation?: AbortSignal) => Promise<void>;

async function waitUntilStopped(stack: Promise<void>) {
  await stack;
  throw new Error("The Slides stack stopped before it was ready.");
}

async function settle(stack: Promise<void>) {
  try {
    await stack;
  } catch {
    return;
  }
}

export function createBrowserStack(start: StackStarter = runStack) {
  return async function startBrowserStack() {
    const cancellation = new AbortController();
    let resolveReady: () => void = () => undefined;
    const ready = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    const stack = start("start", resolveReady, cancellation.signal);
    const settled = settle(stack);
    await Promise.race([ready, waitUntilStopped(stack)]);
    return async () => {
      cancellation.abort();
      await settled;
      await stack;
    };
  };
}

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const staffPermissions = ["config:history", "config:publish", "config:rollback", "config:repair"] as const;

function browserClerk(workspaceOrigin: string) {
  const tester = clerkFixture(workspaceOrigin);
  const { name, subject } = newCustomerSession;
  const customer = clerkFixture(workspaceOrigin, "active", name, subject);
  const staff = clerkFixture(workspaceOrigin, "active", "staff", "user_staff", {
    fva: [0, 0],
    iat: Math.floor(Date.now() / 1_000),
  });
  const staffNoHistory = clerkFixture(workspaceOrigin, "active", "staff-no-history", "user_staff_no_history", {
    fva: [0, 0],
    iat: Math.floor(Date.now() / 1_000),
  });
  return {
    ...tester,
    staff,
    staffNoHistory,
    provider: clerkFixtureProvider(tester, customer, staff, staffNoHistory),
  };
}

async function createBrowserApi(path: string, token: string) {
  await initializePublicCopy(path, defaultProductSettings, "2026-12-23T10:00:00.000Z");
  const { host, ports } = localStack;
  const database = await createMigratedPgliteDatabase();
  const workspaceOrigin = `http://${localStack.workspaceHost}:${ports.web}`;
  const clerk = browserClerk(workspaceOrigin);
  const session = { ...clerk.options, ...limitsFor("workspaceSession", defaultLimits) };
  const api = createApi(undefined, {
    workspaceOrigin,
    workspaceAuth: (accounts) => createClerkWorkspaceAuth(session, clerk.provider, accounts),
    siteOrigin: `http://${host}:${ports.site}`,
    publicSettingsCopyFile: path,
    settingsDelivery: limitsFor("settingsDelivery", defaultLimits),
    staffAuthorization: { operationsTenantId, ...limitsFor("staffAuthorization", defaultLimits) },
    database,
  });
  const sessionStatus = z.enum(["active", "revoked", "unavailable"]);
  api.post("/__fixture/clerk/session", async (request, reply) => {
    if (request.headers.authorization !== `Bearer ${token}`) return reply.code(404).send();
    const status = sessionStatus.safeParse(request.body);
    if (!status.success) return reply.code(400).send();
    clerk.setSessionStatus(status.data);
    return reply.code(204).send();
  });
  const exchange = await api.inject({
    method: "POST",
    url: privateSessionExchangePath,
    headers: { authorization: `Bearer ${clerk.staff.browserToken}` },
  });
  if (exchange.statusCode !== 200) throw new Error("Could not sign in the browser staff fixture.");
  const account = await database.resolveAccount({ provider: "clerk", subject: clerk.staff.subject });
  if (account === undefined) throw new Error("The browser staff fixture account was not provisioned.");
  for (const permission of staffPermissions) {
    await runStaffCli(["grant", account.userId, permission, "Playwright browser setup"], {
      env: { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId },
      openDatabase: () => ({ ...database, close: () => Promise.resolve() }),
      write: () => {},
    });
  }
  const exchangeNoHistory = await api.inject({
    method: "POST",
    url: privateSessionExchangePath,
    headers: { authorization: `Bearer ${clerk.staffNoHistory.browserToken}` },
  });
  if (exchangeNoHistory.statusCode !== 200) {
    throw new Error("Could not sign in the browser staff-without-history fixture.");
  }
  const accountNoHistory = await database.resolveAccount({
    provider: "clerk",
    subject: clerk.staffNoHistory.subject,
  });
  if (accountNoHistory === undefined) {
    throw new Error("The browser staff-without-history fixture account was not provisioned.");
  }
  await runStaffCli(["grant", accountNoHistory.userId, "config:publish", "Playwright browser setup"], {
    env: { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId },
    openDatabase: () => ({ ...database, close: () => Promise.resolve() }),
    write: () => {},
  });
  return {
    api,
    staffToken: clerk.staff.workspaceToken,
    staffNoHistoryToken: clerk.staffNoHistory.workspaceToken,
  };
}

async function startOfflineStack(environment: string | undefined) {
  if (environment === "ci") process.env["APP_ENVIRONMENT"] = "local";
  try {
    return await createBrowserStack((mode, ready, cancellation) =>
      runStack(mode, ready, cancellation, { externalApi: true }),
    )();
  } finally {
    if (environment === "ci") process.env["APP_ENVIRONMENT"] = environment;
  }
}
export default async function setup() {
  const environment = process.env["APP_ENVIRONMENT"];
  if (environment === "staging" || environment === "production") {
    throw new Error("The offline Clerk fixture cannot run in a hosted environment.");
  }
  const folder = await mkdtemp(join(tmpdir(), "slides-browser-settings-"));
  const token = randomUUID();
  let api: Awaited<ReturnType<typeof createBrowserApi>>["api"] | undefined;
  async function cleanup() {
    delete process.env["SLIDES_E2E_OPERATOR_TOKEN"];
    delete process.env["SLIDES_E2E_STAFF_TOKEN"];
    delete process.env["SLIDES_E2E_STAFF_NO_HISTORY_TOKEN"];
    try {
      await api?.close();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
  try {
    const browserApi = await createBrowserApi(join(folder, "public-settings-copy.json"), token);
    api = browserApi.api;
    await api.listen({ host: localStack.host, port: localStack.ports.api });
    process.env["SLIDES_E2E_OPERATOR_TOKEN"] = token;
    process.env["SLIDES_E2E_STAFF_TOKEN"] = browserApi.staffToken;
    process.env["SLIDES_E2E_STAFF_NO_HISTORY_TOKEN"] = browserApi.staffNoHistoryToken;
    const stop = await startOfflineStack(environment);
    return async () => {
      try {
        await stop();
      } finally {
        await cleanup();
      }
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
