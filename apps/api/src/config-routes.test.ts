import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { privateSessionExchangePath } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { staffPermissions, type ConfigPermission } from "@acme/authz";
import { defaultLimits, limitsFor } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { runStaffCli } from "../../../tooling/db/staff-cli.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createFilePublicSettingsStore, initializePublicCopy } from "./public-settings-store.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const delivery = limitsFor("settingsDelivery", defaultLimits);
const budgets = loadOutboundBudgets({});
const maxFactorAge = budgets.staffAuthorization.staffSecondFactorMaxAgeSeconds;
const staffEnv = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId };
const cleanup: Array<() => Promise<unknown>> = [];
const base = { appName: "LiveBrand", artifactTypes: [{ key: "slides", label: "Presentations", available: true }] };

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((fn) => fn()));
});

function staffClerk(name: string, secondFactorMinutes = 0) {
  return clerkFixture(origin, "active", name, `user_${name}`, {
    fva: [5, secondFactorMinutes],
    iat: issuedAt / 1_000,
  });
}

async function createTestHarness(...sessions: ReturnType<typeof staffClerk>[]) {
  const folder = await mkdtemp(join(tmpdir(), "slides-routes-"));
  const filePath = join(folder, "public-copy.json");
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  await initializePublicCopy(
    filePath,
    { appName: "Lectern", artifactTypes: base.artifactTypes },
    "2026-12-23T10:00:00.000Z",
  );
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  let clock = issuedAt;
  const now = () => new Date(clock);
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

  async function signIn(session: ReturnType<typeof staffClerk>) {
    const exchange = await api.inject({
      method: "POST",
      url: privateSessionExchangePath,
      headers: { authorization: `Bearer ${session.browserToken}` },
    });
    expect(exchange.statusCode).toBe(200);
    expect(exchange.json()).toMatchObject({ token: session.workspaceToken });
    const account = await database.resolveAccount({ provider: "clerk", subject: session.subject });
    if (account === undefined) throw new Error("Fixture account was not provisioned");
    return account.userId;
  }

  async function grant(userId: UserId, ...permissions: ConfigPermission[]) {
    await pool.query("RESET ROLE");
    try {
      for (const permission of permissions) {
        await runStaffCli(["grant", userId, permission, "Config route test"], {
          env: staffEnv,
          now,
          openDatabase: () => ({ ...database, close: () => Promise.resolve() }),
          write: () => {},
        });
      }
    } finally {
      await pool.query("SET ROLE slides_app");
    }
  }

  const send = (
    method: "GET" | "POST",
    url: string,
    token: string,
    payload?: Record<string, unknown>,
    requestId?: string,
  ) =>
    api.inject({
      method,
      url,
      headers: { authorization: `Bearer ${token}`, ...(requestId ? { "x-request-id": requestId } : {}) },
      ...(payload === undefined ? {} : { payload }),
    });

  return {
    api,
    signIn,
    grant,
    send,
    missing: (method: "GET" | "POST", url: string, token: string, payload?: Record<string, unknown>) =>
      unmounted.inject({
        method,
        url,
        headers: { authorization: `Bearer ${token}` },
        ...(payload === undefined ? {} : { payload }),
      }),
    setAgeSeconds: (seconds: number) => {
      clock = issuedAt + seconds * 1_000;
    },
  };
}

test("hides publish from callers without the grant and rejects invalid payloads with correlated error IDs", async () => {
  const reviewer = staffClerk("reviewer");
  const publisher = staffClerk("publisher");
  const h = await createTestHarness(reviewer, publisher);
  await h.grant(await h.signIn(reviewer), "config:history");
  await h.grant(await h.signIn(publisher), "config:history", "config:publish", "config:rollback");

  const payload = { expectedVersion: 0, idempotencyKey: "k-d", settings: base };
  const denied = await h.send("POST", "/internal/config/publish", reviewer.workspaceToken, payload, "req-deny");
  const missing = await h.missing("POST", "/internal/config/publish", reviewer.workspaceToken, payload);
  expect(denied.statusCode).toBe(404);
  expect(denied.body).toBe(missing.body);
  expect(denied.headers["cache-control"]).toBe(missing.headers["cache-control"]);

  const invalid = await h.send(
    "POST",
    "/internal/config/publish",
    publisher.workspaceToken,
    { expectedVersion: 0, idempotencyKey: "k-b", settings: { appName: "<bad>" } },
    "req-bad",
  );
  expect([invalid.statusCode, invalid.json()]).toEqual([
    400,
    expect.objectContaining({ code: "VALIDATION_ERROR", requestId: "req-bad" }),
  ]);
}, 30_000);

test("publishes over HTTP, rejects stale writes, and serves history to reviewers", async () => {
  const reviewer = staffClerk("reviewer");
  const publisher = staffClerk("publisher");
  const h = await createTestHarness(reviewer, publisher);
  await h.grant(await h.signIn(reviewer), "config:history");
  await h.grant(await h.signIn(publisher), "config:history", "config:publish");

  const published = await h.send("POST", "/internal/config/publish", publisher.workspaceToken, {
    expectedVersion: 0,
    idempotencyKey: "k-1",
    settings: { ...base, copy: { homeLead: "Dynamic lead copy." } },
  });
  expect([published.statusCode, published.headers["cache-control"], published.json()]).toEqual([
    200,
    "no-store",
    expect.objectContaining({ status: "delivered", resultingVersion: 1 }),
  ]);
  expect((await h.api.inject("/public/branding")).json()).toEqual({
    appName: "LiveBrand",
    faviconUrl: "/favicon.png",
  });
  expect((await h.api.inject("/public/content")).json()).toMatchObject({
    copy: { homeLead: "Dynamic lead copy." },
  });

  const stale = await h.send("POST", "/internal/config/publish", publisher.workspaceToken, {
    expectedVersion: 0,
    idempotencyKey: "k-stale",
    settings: base,
  });
  expect(stale.statusCode).toBe(409);
  const history = await h.send("GET", "/internal/config/history", reviewer.workspaceToken);
  expect(history.headers["cache-control"]).toBe("no-store");
  expect(history.json()).toMatchObject({ activeVersion: 1 });
}, 30_000);

test("enforces published feature flags and localization across public and RPC routes", async () => {
  const publisher = staffClerk("publisher");
  const h = await createTestHarness(publisher);
  await h.grant(await h.signIn(publisher), "config:publish");

  const gated = await h.send("POST", "/internal/config/publish", publisher.workspaceToken, {
    expectedVersion: 0,
    idempotencyKey: "k-gated",
    settings: {
      ...base,
      theme: { defaultMode: "dark", light: { background: "#EEF2FF" } },
      features: { artifactCatalog: false, themeSync: false, helpPage: false },
      localization: { locale: "ar", direction: "rtl" },
    },
  });
  expect(gated.statusCode).toBe(200);
  expect((await h.api.inject("/rpc/workspace/bootstrap")).json()).toEqual({
    json: { appName: "LiveBrand", artifactTypes: [] },
  });
  expect((await h.api.inject("/rpc/workspace/theme")).json()).toEqual({ json: {} });
  expect((await h.api.inject("/public/features")).json()).toMatchObject({
    artifactCatalog: false,
    themeSync: false,
    helpPage: false,
  });
  expect((await h.api.inject("/public/localization")).json()).toMatchObject({
    locale: "ar",
    direction: "rtl",
  });
}, 30_000);

test("enforces single-permission grants and the second-factor window on all five config routes", async () => {
  const seeder = staffClerk("seeder");
  const ungranted = staffClerk("none");
  const missingFactor = staffClerk("nofactor", -1);
  const holders = staffPermissions.map((permission, index) => ({
    permission,
    session: staffClerk(`perm${index}`),
  }));
  const h = await createTestHarness(seeder, ungranted, missingFactor, ...holders.map((entry) => entry.session));

  await h.grant(await h.signIn(seeder), "config:publish");
  await h.signIn(ungranted);
  await h.grant(await h.signIn(missingFactor), ...staffPermissions);
  for (const holder of holders) {
    await h.grant(await h.signIn(holder.session), holder.permission);
  }

  // Seed version 1 so rollback and repair-delivery exercise their authorized paths.
  const seeded = await h.send("POST", "/internal/config/publish", seeder.workspaceToken, {
    expectedVersion: 0,
    idempotencyKey: "seed-v1",
    settings: base,
  });
  expect(seeded.statusCode).toBe(200);

  let version = 1;
  const routes = [
    {
      name: "history",
      method: "GET" as const,
      url: "/internal/config/history",
      permission: "config:history" as const,
      recent: false,
      body: () => undefined,
    },
    {
      name: "review",
      method: "POST" as const,
      url: "/internal/config/review",
      permission: "config:publish" as const,
      recent: true,
      body: () => ({ settings: base }),
    },
    {
      name: "publish",
      method: "POST" as const,
      url: "/internal/config/publish",
      permission: "config:publish" as const,
      recent: true,
      body: () => ({ expectedVersion: version, idempotencyKey: `pub-${version}`, settings: base }),
    },
    {
      name: "rollback",
      method: "POST" as const,
      url: "/internal/config/rollback",
      permission: "config:rollback" as const,
      recent: true,
      body: () => ({
        expectedVersion: version,
        sourceVersion: 1,
        idempotencyKey: `rb-${version}`,
        reason: "Matrix verification",
      }),
    },
    {
      name: "repair-delivery",
      method: "POST" as const,
      url: "/internal/config/repair-delivery",
      permission: "config:repair" as const,
      recent: true,
      body: () => ({}),
    },
  ];

  for (const route of routes) {
    const missing = await h.missing(route.method, route.url, ungranted.workspaceToken, route.body());
    const none = await h.send(route.method, route.url, ungranted.workspaceToken, route.body());
    expect([route.name, "none", none.statusCode, none.body, none.headers["cache-control"]]).toEqual([
      route.name,
      "none",
      404,
      missing.body,
      missing.headers["cache-control"],
    ]);

    for (const holder of holders) {
      h.setAgeSeconds(0);
      const response = await h.send(route.method, route.url, holder.session.workspaceToken, route.body());
      if (holder.permission === route.permission) {
        expect([route.name, holder.permission, response.statusCode, response.headers["cache-control"]]).toEqual([
          route.name,
          holder.permission,
          200,
          "no-store",
        ]);
        if (route.name === "publish" || route.name === "rollback") version += 1;
      } else {
        expect([route.name, holder.permission, response.statusCode, response.body]).toEqual([
          route.name,
          holder.permission,
          404,
          missing.body,
        ]);
      }
    }

    const noFactor = await h.send(
      route.method,
      route.url,
      missingFactor.workspaceToken,
      route.body(),
      `req-nf-${route.name}`,
    );
    expect([route.name, "missing-factor", noFactor.statusCode, noFactor.json()]).toEqual([
      route.name,
      "missing-factor",
      403,
      expect.objectContaining({ code: "REVERIFICATION_REQUIRED", requestId: `req-nf-${route.name}` }),
    ]);

    const holder = holders.find((entry) => entry.permission === route.permission);
    if (holder === undefined) throw new Error(`Missing holder for ${route.permission}`);
    h.setAgeSeconds(maxFactorAge + 1);
    const stale = await h.send(
      route.method,
      route.url,
      holder.session.workspaceToken,
      route.body(),
      `req-stale-${route.name}`,
    );
    if (route.recent) {
      expect([route.name, "stale", stale.statusCode, stale.headers["cache-control"], stale.json()]).toEqual([
        route.name,
        "stale",
        403,
        "no-store",
        expect.objectContaining({ code: "REVERIFICATION_REQUIRED", requestId: `req-stale-${route.name}` }),
      ]);
    } else {
      expect([route.name, "stale", stale.statusCode, stale.headers["cache-control"]]).toEqual([
        route.name,
        "stale",
        200,
        "no-store",
      ]);
    }
  }
}, 60_000);
