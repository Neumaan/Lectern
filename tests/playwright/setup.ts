import { sellablePlans, startDodo } from "../fakes/dodo.ts";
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
import { listStaffPermissions } from "@acme/db";
import { clerkFixture, clerkFixtureProvider } from "../fakes/clerk.ts";
import { newCustomerSession } from "../fakes/clerk-sign-up.ts";
import { createStaffReverificationFixture } from "../fakes/clerk-staff-reverify.ts";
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
  const reverification = createStaffReverificationFixture(workspaceOrigin);
  const recentFactor = { fva: [0, 0], iat: reverification.now().getTime() / 1_000 };
  const timing = { iat: recentFactor.iat, now: reverification.now };
  const staff = clerkFixture(workspaceOrigin, "active", "staff", "user_staff", recentFactor, timing);
  const staffNoHistory = clerkFixture(
    workspaceOrigin,
    "active",
    "staffnohistory",
    "user_staff_no_history",
    recentFactor,
    timing,
  );
  const provider = clerkFixtureProvider(tester, customer, staff, staffNoHistory, reverification.session);
  return {
    ...tester,
    staff,
    staffNoHistory,
    now: reverification.now,
    provider: {
      ...provider,
      verify: (token: string) =>
        reverification.acceptsToken(token) ? reverification.verify(token) : provider.verify(token),
      mint: (id: string, lifetime: number) =>
        id === reverification.session.sessionId ? reverification.mint(lifetime) : provider.mint(id, lifetime),
    },
  };
}

function registerSessionFixtureRoute(
  api: ReturnType<typeof createApi>,
  token: string,
  setSessionStatus: (next: "active" | "revoked" | "unavailable") => void,
) {
  const sessionStatus = z.enum(["active", "revoked", "unavailable"]);
  api.post("/__fixture/clerk/session", async (request, reply) => {
    if (request.headers.authorization !== `Bearer ${token}`) return reply.code(404).send();
    const status = sessionStatus.safeParse(request.body);
    if (!status.success) return reply.code(400).send();
    setSessionStatus(status.data);
    return reply.code(204).send();
  });
}

async function grantBrowserStaffPermissions(
  api: ReturnType<typeof createApi>,
  database: Awaited<ReturnType<typeof createMigratedPgliteDatabase>>,
  fixture: { browserToken: string; subject: string },
  permissions: readonly (typeof staffPermissions)[number][],
) {
  const exchange = await api.inject({
    method: "POST",
    url: privateSessionExchangePath,
    headers: { authorization: `Bearer ${fixture.browserToken}` },
  });
  if (exchange.statusCode !== 200) throw new Error(`Could not sign in browser fixture ${fixture.subject}.`);
  const account = await database.resolveAccount({ provider: "clerk", subject: fixture.subject });
  if (account === undefined) throw new Error(`Browser fixture account ${fixture.subject} was not provisioned.`);
  const env = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId };
  const openDatabase = () => ({ ...database, close: () => Promise.resolve() });
  const write = () => {};
  for (const permission of permissions) {
    const args = ["grant", account.userId, permission, "Playwright browser setup"];
    await runStaffCli(args, { env, openDatabase, write });
  }
}

type DodoSession =
  Awaited<ReturnType<typeof startDodo>>["checkout"]["sessions"] extends Map<string, infer S> ? S : never;

function recordDodoPurchase(dodo: Awaited<ReturnType<typeof startDodo>>, session: DodoSession, seq: number) {
  const { order_id: orderId, tenant_id: tenantId } = session.request.metadata;
  const productId = session.request.product_cart[0]?.product_id ?? "starter-12";
  const start = dodo.checkout.clock.now;
  const createdAt = start.toISOString();
  const nextBillingDate = new Date(start.getTime() + 365 * 24 * 60 * 60_000).toISOString();
  const customer = { customer_id: session.request.customer.customer_id, email: "e2e@example.com", name: "E2E" };
  const metadata = { order_id: String(orderId), tenant_id: String(tenantId) };
  const [subId, payId] = [`sub_e2e_${seq}`, `pay_e2e_${seq}`];
  const common = { customer, metadata, created_at: createdAt };
  dodo.records.subscriptions.set(subId, {
    ...common,
    subscription_id: subId,
    product_id: productId,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: createdAt,
    next_billing_date: nextBillingDate,
  });
  dodo.records.payments.set(payId, {
    ...common,
    payment_id: payId,
    subscription_id: subId,
    product_cart: [{ product_id: productId, quantity: 1 }],
    total_amount: 14_400,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    refunds: [],
    disputes: [],
  });
  return { payId, start };
}

async function seedBrowserDodoPayment(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  database: Awaited<ReturnType<typeof createMigratedPgliteDatabase>>,
  sessionId: string,
): Promise<boolean> {
  const session = dodo.checkout.sessions.get(sessionId);
  if (session === undefined) return false;
  const { payId, start } = recordDodoPurchase(dodo, session, dodo.records.payments.size + 1);
  const { createOperations } = await import("@acme/billing");
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: dodo.billing.purchaseSync.deadlineMs,
    now: () => start,
  });
  await ops.syncPurchase({ kind: "payment", id: payId });
  return true;
}

function registerDodoFixtureRoute(
  api: ReturnType<typeof createApi>,
  token: string,
  dodo: Awaited<ReturnType<typeof startDodo>>,
  database: Awaited<ReturnType<typeof createMigratedPgliteDatabase>>,
) {
  const bodySchema = z.object({ sessionId: z.string().min(1) });
  api.post("/__fixture/dodo/pay", async (request, reply) => {
    if (request.headers.authorization !== `Bearer ${token}`) return reply.code(404).send();
    const parsed = bodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send();
    const seeded = await seedBrowserDodoPayment(dodo, database, parsed.data.sessionId);
    return reply.code(seeded ? 204 : 404).send();
  });
}

async function createBrowserApi(path: string, token: string) {
  const settings = { ...defaultProductSettings, billing: sellablePlans() };
  await initializePublicCopy(path, settings, "2026-12-23T10:00:00.000Z");
  const { ports } = localStack;
  const database = await createMigratedPgliteDatabase();
  const workspaceOrigin = `http://${localStack.workspaceHost}:${ports.web}`;
  const clerk = browserClerk(workspaceOrigin);
  const staffAuthorization = { operationsTenantId, ...limitsFor("staffAuthorization", defaultLimits) };
  const session = {
    ...clerk.options,
    ...limitsFor("workspaceSession", defaultLimits),
    now: clerk.now,
    staffSecondFactorMaxAgeSeconds: staffAuthorization.staffSecondFactorMaxAgeSeconds,
    isStaff: (userId: Parameters<typeof listStaffPermissions>[1]) =>
      database.withTenant(operationsTenantId, async (tx) => (await listStaffPermissions(tx, userId)).length > 0),
  };
  const dodo = await startDodo();
  dodo.checkout.clock.now = new Date();
  const api = createApi(undefined, {
    productSettings: settings,
    billing: dodo.billing,
    workspaceOrigin,
    workspaceAuth: (accounts) => createClerkWorkspaceAuth(session, clerk.provider, accounts),
    siteOrigin: `http://${localStack.siteHost}:${ports.site}`,
    publicSettingsCopyFile: path,
    settingsDelivery: limitsFor("settingsDelivery", defaultLimits),
    staffAuthorization,
    database,
  });
  api.addHook("onClose", dodo.close);
  registerSessionFixtureRoute(api, token, clerk.setSessionStatus);
  registerDodoFixtureRoute(api, token, dodo, database);
  await grantBrowserStaffPermissions(api, database, clerk.staff, staffPermissions);
  await grantBrowserStaffPermissions(api, database, clerk.staffNoHistory, ["config:publish"]);
  const staffToken = clerk.staff.workspaceToken;
  return { api, staffToken, staffNoHistoryToken: clerk.staffNoHistory.workspaceToken };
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

async function cleanupBrowserSetup(folder: string, api?: ReturnType<typeof createApi>) {
  delete process.env["SLIDES_E2E_OPERATOR_TOKEN"];
  delete process.env["SLIDES_E2E_STAFF_TOKEN"];
  delete process.env["SLIDES_E2E_STAFF_NO_HISTORY_TOKEN"];
  try {
    await api?.close();
  } finally {
    await rm(folder, { recursive: true, force: true });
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
        await cleanupBrowserSetup(folder, api);
      }
    };
  } catch (error) {
    await cleanupBrowserSetup(folder, api);
    throw error;
  }
}
