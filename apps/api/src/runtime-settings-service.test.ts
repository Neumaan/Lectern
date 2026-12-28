import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ConfigActor } from "@acme/authz";
import { defaultLimits, limitsFor, publishedSettingsEnvelopeSchema } from "@acme/config";
import { UnknownCommitOutcomeFailure, type Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import {
  createFilePublicSettingsStore,
  createPublicSettingsStore,
  initializePublicCopy,
} from "./public-settings-store.ts";
import { createFileCopyStorage } from "./public-copy-storage.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const userId = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const staff = (permissions: ConfigActor["permissions"]): ConfigActor => ({
  kind: "staff",
  tenantId,
  userId,
  permissions,
});
const delivery = limitsFor("settingsDelivery", defaultLimits);
const cleanup: Array<() => Promise<unknown>> = [];

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((fn) => fn()));
});

async function setupServiceEnv() {
  const folder = await mkdtemp(join(tmpdir(), "slides-svc-"));
  const filePath = join(folder, "public-copy.json");
  cleanup.push(() => rm(folder, { recursive: true, force: true }));
  await initializePublicCopy(
    filePath,
    { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides", available: true }] },
    "2026-12-23T10:00:00.000Z",
  );
  const database = await createMigratedPgliteDatabase();
  cleanup.push(() => database.close());
  return { filePath, database };
}

function createToggleableStore(filePath: string) {
  let failWrites = true;
  const storage = createFileCopyStorage(filePath);
  const store = createPublicSettingsStore(delivery, {
    get: () => storage.get(),
    put: (body, condition) =>
      failWrites ? Promise.reject(new Error("storage offline")) : storage.put(body, condition),
  });
  return {
    store,
    allowWrites: () => {
      failWrites = false;
    },
  };
}

test("recovers pending delivery, prevents stale overwrite, and checks revoked permissions", async () => {
  const { filePath, database } = await setupServiceEnv();
  const { store, allowWrites } = createToggleableStore(filePath);
  const service = createRuntimeSettingsService({ database, publicCopy: store });
  const publisher = staff(["config:publish", "config:history"]);
  const reviewer = staff(["config:history"]);
  const payload1 = {
    expectedVersion: 0,
    idempotencyKey: "pub-1",
    settings: { appName: "BrandOne", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  };
  expect((await service.publish(publisher, payload1)).status).toBe("pending_delivery");
  expect((await store.read()).settings.appName).toBe("Lectern");
  await expect(service.publish(reviewer, payload1)).rejects.toBeInstanceOf(ForbiddenFailure);

  allowWrites();
  const recovered = await service.publish(publisher, payload1);
  expect([recovered.status, recovered.replayed, (await store.read()).settings.appName]).toEqual([
    "delivered",
    true,
    "BrandOne",
  ]);
  await service.publish(publisher, {
    expectedVersion: 1,
    idempotencyKey: "pub-2",
    settings: { appName: "BrandTwo", artifactTypes: [{ key: "slides", label: "Decks", available: false }] },
  });
  expect((await service.publish(publisher, payload1)).skippedAsStale).toBe(true);
  expect((await store.read()).settings.appName).toBe("BrandTwo");
  expect((await service.getHistory(reviewer)).audit).toHaveLength(2);
}, 30_000);

test("supports review, rollback, explicit repair, and version pinning for in-flight work", async () => {
  const { filePath, database } = await setupServiceEnv();
  const store = createFilePublicSettingsStore(delivery, filePath);
  const service = createRuntimeSettingsService({ database, publicCopy: store });
  const operator = staff(["config:history", "config:publish", "config:rollback", "config:repair"]);
  const alpha = {
    appName: "Alpha",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    features: { helpPage: false },
    localization: { direction: "rtl" as const },
  };

  expect((await service.review(operator, { settings: alpha })).changedFields).toEqual(
    expect.arrayContaining(["appName", "features", "localization"]),
  );
  await service.publish(operator, { expectedVersion: 0, idempotencyKey: "a1", settings: alpha });
  const pinnedVersion = (await service.resolveVersion(tenantId))?.settingsVersion;
  await service.publish(operator, {
    expectedVersion: 1,
    idempotencyKey: "a2",
    settings: { ...alpha, appName: "Beta", navigation: { openWorkspaceLabel: "Launch Beta" } },
  });
  const rolledBack = await service.rollback(operator, {
    expectedVersion: 2,
    sourceVersion: 1,
    idempotencyKey: "rb1",
    reason: "Revert to Alpha",
  });
  expect([rolledBack.resultingVersion, (await store.read()).settings.appName]).toEqual([3, "Alpha"]);
  expect((await service.resolveVersion(tenantId, pinnedVersion))?.settings.appName).toBe("Alpha");
  expect((await service.resolveVersion(tenantId, 2))?.settings.appName).toBe("Beta");
  expect((await service.resolveVersion(tenantId))?.settingsVersion).toBe(3);
  expect(await service.repairDelivery(operator, {})).toMatchObject({ status: "delivered", skippedAsStale: true });
}, 30_000);

test("refuses a publish that would turn off every sign-in method and keeps the published state", async () => {
  const { filePath, database } = await setupServiceEnv();
  const store = createFilePublicSettingsStore(delivery, filePath);
  const service = createRuntimeSettingsService({ database, publicCopy: store });
  const operator = staff(["config:history", "config:publish"]);
  const lockedOut = {
    appName: "Locked",
    artifactTypes: [{ key: "slides", label: "Slides", available: true }],
    features: { emailCodeSignIn: false, googleSignIn: false },
  };

  await expect(service.review(operator, { settings: lockedOut })).rejects.toBeInstanceOf(ValidationFailure);
  await expect(
    service.publish(operator, { expectedVersion: 0, idempotencyKey: "locked-1", settings: lockedOut }),
  ).rejects.toBeInstanceOf(ValidationFailure);
  expect((await store.read()).settings.appName).toBe("Lectern");
  expect(await service.resolveVersion(tenantId)).toBeUndefined();
  expect((await service.getHistory(operator)).audit).toEqual([]);
}, 30_000);

function withLostNextCommit(database: Database) {
  let loseNext = false;
  const wrapped: Database = {
    checkReadiness: () => database.checkReadiness(),
    close: () => database.close(),
    async withTenant(id, run) {
      const result = await database.withTenant(id, run);
      if (loseNext) {
        loseNext = false;
        throw new UnknownCommitOutcomeFailure({ code: "UNKNOWN_COMMIT_OUTCOME" });
      }
      return result;
    },
  };
  return {
    database: wrapped,
    loseNextCommit: () => {
      loseNext = true;
    },
  };
}

test("reconciles an unknown commit outcome against the durable receipt without duplicating writes", async () => {
  const { filePath, database } = await setupServiceEnv();
  const store = createFilePublicSettingsStore(delivery, filePath);
  const flaky = withLostNextCommit(database);
  flaky.loseNextCommit();
  const service = createRuntimeSettingsService({ database: flaky.database, publicCopy: store });
  const operator = staff(["config:history", "config:publish"]);
  const outcome = await service.publish(operator, {
    expectedVersion: 0,
    idempotencyKey: "uncertain-commit-1",
    settings: { appName: "Recovered", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  });
  expect([outcome.status, outcome.replayed, outcome.resultingVersion]).toEqual(["delivered", true, 1]);
  expect((await store.read()).settings.appName).toBe("Recovered");
  const history = await service.getHistory(operator);
  expect([history.activeVersion, history.versions.length, history.audit.length]).toEqual([1, 1, 1]);
}, 30_000);

test("repairs pending delivery explicitly, denies reviewer rollback, and reconciles rollback commit loss", async () => {
  const { filePath, database } = await setupServiceEnv();
  const { store, allowWrites } = createToggleableStore(filePath);
  const flaky = withLostNextCommit(database);
  const service = createRuntimeSettingsService({ database: flaky.database, publicCopy: store });
  const operator = staff(["config:history", "config:publish", "config:rollback", "config:repair"]);
  const reviewer = staff(["config:history"]);
  const baseTypes = [{ key: "slides", label: "Decks", available: true }];

  const pending = await service.publish(operator, {
    expectedVersion: 0,
    idempotencyKey: "rep-1",
    settings: { appName: "PendingOne", artifactTypes: baseTypes },
  });
  expect(pending.status).toBe("pending_delivery");
  allowWrites();
  const repaired = await service.repairDelivery(operator, {});
  expect([repaired.status, repaired.activeVersion, repaired.skippedAsStale]).toEqual(["delivered", 1, false]);
  await service.publish(operator, {
    expectedVersion: 1,
    idempotencyKey: "rep-2",
    settings: { appName: "PendingTwo", artifactTypes: baseTypes },
  });
  const rollbackInput = {
    expectedVersion: 2,
    sourceVersion: 1,
    idempotencyKey: "rb-reconcile",
    reason: "Rollback with lost response",
  };
  await expect(service.rollback(reviewer, rollbackInput)).rejects.toBeInstanceOf(ForbiddenFailure);
  flaky.loseNextCommit();
  const reconciled = await service.rollback(operator, rollbackInput);
  expect([reconciled.status, reconciled.replayed, reconciled.resultingVersion]).toEqual(["delivered", true, 3]);
  expect((await store.read()).settings.appName).toBe("PendingOne");
}, 30_000);

/** A service over a fresh database and file copy, with an operator who may read history and publish. */
async function setupPublisher() {
  const { filePath, database } = await setupServiceEnv();
  const service = createRuntimeSettingsService({
    database,
    publicCopy: createFilePublicSettingsStore(delivery, filePath),
  });
  return { filePath, service, operator: staff(["config:history", "config:publish", "config:repair"]) };
}

test("repairs an invalidated copy from Postgres without duplicating history and refuses a conflicting copy", async () => {
  const { filePath, service, operator } = await setupPublisher();
  await service.publish(operator, {
    expectedVersion: 0,
    idempotencyKey: "repair-history-1",
    settings: { appName: "Published", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  });
  await writeFile(filePath, "{invalidated", "utf8");

  expect(await service.repairDelivery(operator, {})).toEqual({
    status: "delivered",
    targetVersion: 1,
    activeVersion: 1,
    skippedAsStale: false,
  });
  const history = await service.getHistory(operator);
  expect([history.activeVersion, history.versions.length, history.audit.length]).toEqual([1, 1, 1]);
  expect((await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName).toBe("Published");

  const forged = {
    ...publishedSettingsEnvelopeSchema.parse(JSON.parse(await readFile(filePath, "utf8"))),
    settings: { appName: "Forged", artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  };
  await writeFile(filePath, JSON.stringify(forged), "utf8");
  expect(await service.repairDelivery(operator, {})).toMatchObject({
    status: "pending_delivery",
    targetVersion: 1,
  });
  expect((await createFilePublicSettingsStore(delivery, filePath).read()).settings.appName).toBe("Forged");
  expect((await service.getHistory(operator)).versions).toHaveLength(1);
}, 30_000);

// The first review lists every schema field; later ones list exactly the fields a candidate changes, including
// fields added after the hand-kept list (sign-in copy, UI labels, runtime limits, branding).
test("reviews every product settings field the schema declares", async () => {
  const { service, operator } = await setupPublisher();
  const published = { appName: "Reviewed", artifactTypes: [{ key: "slides", label: "Decks", available: true }] };
  expect((await service.review(operator, { settings: published })).changedFields).toEqual([
    "appName",
    "artifactTypes",
    "theme",
    "navigation",
    "copy",
    "signIn",
    "uiLabels",
    "features",
    "localization",
    "limits",
    "rateLimits",
    "branding",
    "termsVersion",
  ]);
  await service.publish(operator, { expectedVersion: 0, idempotencyKey: "review-fields", settings: published });

  const candidate = {
    ...published,
    limits: { temporaryCopyTtlMs: 3_600_000 },
    rateLimits: { staffCommandsPerMinute: 10 },
    branding: { faviconUrl: "/brand.png" },
  };
  expect((await service.review(operator, { settings: candidate })).changedFields).toEqual([
    "limits",
    "rateLimits",
    "branding",
  ]);
}, 30_000);
