import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultLimits, limitsFor } from "@acme/config";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { afterEach } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../../tests/fakes/clerk.ts";
import { createApi } from "../index.ts";
import { loadOutboundBudgets } from "../outbound-budgets.ts";
import { createFilePublicSettingsStore, initializePublicCopy } from "../public-settings-store.ts";
import {
  changeStaffViaCli,
  createMigratedAppDatabase,
  exchangeBrowserSession,
  resolveFixtureUserId,
  staffClerkFixture,
  withOwnerRole,
} from "./helpers.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const delivery = limitsFor("settingsDelivery", defaultLimits);
const budgets = loadOutboundBudgets({});

export const maxFactorAge = budgets.staffAuthorization.staffSecondFactorMaxAgeSeconds;
export const baseConfigSettings = {
  appName: "LiveBrand",
  artifactTypes: [{ key: "slides", label: "Presentations", available: true }],
};
export const staffClerk = (name: string, m = 0) => staffClerkFixture(origin, issuedAt, name, m);

const cleanup: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((fn) => fn()));
});

export type SendParams = {
  method: "GET" | "POST";
  url: string;
  token: string;
  payload?: Record<string, unknown> | undefined;
  requestId?: string | undefined;
  accept?: string | undefined;
};

const injectWith = (target: ReturnType<typeof createApi>, p: SendParams) =>
  target.inject({
    method: p.method,
    url: p.url,
    headers: {
      authorization: `Bearer ${p.token}`,
      ...(p.requestId ? { "x-request-id": p.requestId } : {}),
      ...(p.accept ? { accept: p.accept } : {}),
    },
    ...(p.payload === undefined ? {} : { payload: p.payload }),
  });

async function initPublicCopyFile() {
  const folder = await mkdtemp(join(tmpdir(), "slides-routes-"));
  const filePath = join(folder, "public-copy.json");
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  await initializePublicCopy(
    filePath,
    { appName: "Lectern", artifactTypes: baseConfigSettings.artifactTypes },
    "2026-12-23T10:00:00.000Z",
  );
  return filePath;
}

async function createConfigHarnessApi(sessions: ReturnType<typeof staffClerk>[], now: () => Date) {
  const filePath = await initPublicCopyFile();
  const { pool, database } = await createMigratedAppDatabase();
  const api = createApi(undefined, {
    database,
    publicSettingsStore: createFilePublicSettingsStore(delivery, filePath),
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth(
        { ...clerkFixture(origin).options, ...budgets.workspaceSession, now },
        clerkFixtureProvider(...sessions),
        accounts,
      ),
  });
  const unmounted = createApi();
  cleanup.push(
    () => api.close(),
    () => unmounted.close(),
  );
  return { api, unmounted, pool, database };
}

export async function createConfigTestHarness(...sessions: ReturnType<typeof staffClerk>[]) {
  let clock = issuedAt;
  const now = () => new Date(clock);
  const { api, unmounted, pool, database } = await createConfigHarnessApi(sessions, now);
  const changeGrants = (action: "grant" | "revoke", userId: UserId, permissions: ConfigPermission[]) =>
    changeStaffViaCli({
      pool,
      database,
      operationsTenantId,
      userId,
      action,
      permissions,
      reason: "Config route test",
      now,
    });
  return {
    api,
    signIn: async (s: ReturnType<typeof staffClerk>) => (
      await exchangeBrowserSession(api, s.browserToken),
      resolveFixtureUserId(database, s.subject)
    ),
    grant: (userId: UserId, ...permissions: ConfigPermission[]) => changeGrants("grant", userId, permissions),
    revoke: (userId: UserId, ...permissions: ConfigPermission[]) => changeGrants("revoke", userId, permissions),
    withOperations: <T>(read: Parameters<typeof database.withTenant<T>>[1]) =>
      withOwnerRole(pool, () => database.withTenant(operationsTenantId, read)),
    send: (p: SendParams) => injectWith(api, p),
    missing: (p: SendParams) => injectWith(unmounted, p),
    setAgeSeconds: (seconds: number) => void (clock = issuedAt + seconds * 1_000),
  };
}

export type ConfigTestHarness = Awaited<ReturnType<typeof createConfigTestHarness>>;

export const publishConfig = (
  h: ConfigTestHarness,
  token: string,
  payload: Record<string, unknown>,
  requestId?: string,
) => h.send({ method: "POST", url: "/internal/config/publish", token, payload, requestId });
