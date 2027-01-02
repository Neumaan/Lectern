import { FIELD_ISSUE_MESSAGE } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import { SETTINGS_SCHEMA_VERSION, defaultProductSettings, type ProductSettings } from "@acme/config";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import { call } from "@orpc/server";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { seedBriefSubscriber } from "./tests/brief-subscriber.ts";
import { createMigratedAppDatabase } from "./tests/helpers.ts";
import { createUnfinishedBriefRouter } from "./unfinished-brief-routes.ts";

const fixedNow = new Date("2026-06-15T12:00:00.000Z");

async function makeContext(
  database: Awaited<ReturnType<typeof createMigratedAppDatabase>>["database"],
  subject: string,
) {
  const account = await database.provisionAccount({
    provider: "clerk",
    subject,
    settings: defaultProductSettings,
    now: fixedNow,
  });
  const principal: Principal = {
    tenantId: account.tenantId,
    userId: account.userId,
    sessionExpiresAt: new Date("2026-06-15T13:00:00.000Z"),
  };
  return {
    tenantId: account.tenantId,
    userId: account.userId,
    context: {
      requestId: randomUUID(),
      log: { error: () => {} },
      principal,
    },
  };
}

async function setupRouter(settings: ProductSettings = defaultProductSettings) {
  const { database } = await createMigratedAppDatabase();
  const settingsStore = createMemoryPublicSettingsStore(settings);
  const router = createUnfinishedBriefRouter({
    database,
    settingsStore,
    now: () => fixedNow,
  });
  return { database, settingsStore, router };
}

test("get returns empty brief state and reflects updated onboarding policy from settings", async () => {
  const { database, settingsStore, router } = await setupRouter();
  const owner = await makeContext(database, "user_route_policy");

  const initial = await call(router.get, {}, { context: owner.context });
  expect(initial).toEqual({
    brief: null,
    guidanceDismissed: false,
    policy: {
      briefLifetimeMs: 604_800_000,
      briefMaxLength: 20_000,
      briefSaveIntervalMs: 3_000,
    },
  });

  await settingsStore.deliver({
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion: 2,
    publishedAt: fixedNow.toISOString(),
    settings: {
      ...defaultProductSettings,
      onboarding: { ...defaultProductSettings.onboarding, briefMaxLength: 120, briefSaveIntervalMs: 5_000 },
    },
  });

  const updated = await call(router.get, {}, { context: owner.context });
  expect(updated.policy.briefMaxLength).toBe(120);
  expect(updated.policy.briefSaveIntervalMs).toBe(5_000);
}, 30_000);

test("save rejects text exceeding configured briefMaxLength before writing", async () => {
  const customSettings: ProductSettings = {
    ...defaultProductSettings,
    onboarding: { ...defaultProductSettings.onboarding, briefMaxLength: 12 },
  };
  const { database, router } = await setupRouter(customSettings);
  const owner = await makeContext(database, "user_route_too_long");
  await seedBriefSubscriber(database, owner.tenantId);

  let caught: unknown;
  try {
    await call(router.save, { text: "1234567890123", expectedVersion: null }, { context: owner.context });
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(ValidationFailure);
  if (caught instanceof ValidationFailure) {
    expect(caught.code).toBe("VALIDATION_ERROR");
    expect(caught.fields).toEqual(["text"]);
    expect(caught.issues).toEqual([{ path: "text", message: FIELD_ISSUE_MESSAGE, code: "too_long", limit: 12 }]);
  }
  const rows = await database.withTenant(owner.tenantId, (tx) =>
    tx.execute("SELECT text FROM app.unfinished_briefs"),
  );
  expect(rows).toEqual([]);
}, 30_000);

test("save requires paid access and persists versioned drafts for subscribers", async () => {
  const { database, router } = await setupRouter();
  const unpaid = await makeContext(database, "user_route_unpaid");
  const subscriber = await makeContext(database, "user_route_paid");
  await seedBriefSubscriber(database, subscriber.tenantId);

  let denied: unknown;
  try {
    await call(router.save, { text: "Blocked draft", expectedVersion: null }, { context: unpaid.context });
  } catch (error) {
    denied = error;
  }
  expect(denied).toBeInstanceOf(ForbiddenFailure);
  if (denied instanceof ForbiddenFailure) {
    expect(denied.code).toBe("FORBIDDEN");
    expect(denied.reason).toBe("paid_access_required");
  }

  const saved = await call(
    router.save,
    { text: "Quarterly board update", expectedVersion: null },
    { context: subscriber.context },
  );
  expect(saved.status).toBe("saved");
  expect(saved.brief?.text).toBe("Quarterly board update");
  expect(saved.brief?.version).toBe(1);

  const conflict = await call(
    router.save,
    { text: "Stale edit", expectedVersion: null },
    { context: subscriber.context },
  );
  expect(conflict.status).toBe("conflict");
  expect(conflict.brief?.text).toBe("Quarterly board update");
  expect(conflict.brief?.version).toBe(1);
}, 30_000);

test("guidance persists dismissal state per tenant without leaking across accounts", async () => {
  const { database, router } = await setupRouter();
  const alice = await makeContext(database, "user_route_alice");
  const bob = await makeContext(database, "user_route_bob");

  expect(await call(router.guidance, { dismissed: true }, { context: alice.context })).toEqual({
    dismissed: true,
  });
  expect((await call(router.get, {}, { context: alice.context })).guidanceDismissed).toBe(true);
  expect((await call(router.get, {}, { context: bob.context })).guidanceDismissed).toBe(false);

  expect(await call(router.guidance, { dismissed: false }, { context: alice.context })).toEqual({
    dismissed: false,
  });
  expect((await call(router.get, {}, { context: alice.context })).guidanceDismissed).toBe(false);
}, 30_000);
