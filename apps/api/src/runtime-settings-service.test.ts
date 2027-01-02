import { UnknownCommitOutcomeFailure, type Database } from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { createFilePublicSettingsStore, createPublicSettingsStore } from "./public-settings-store.ts";
import { createFileCopyStorage } from "./public-copy-storage.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import {
  delivery,
  setupPublisher,
  setupServiceEnv,
  staff,
  staffTenantId,
} from "./tests/settings-service-fixture.ts";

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

async function setupFileService() {
  const { filePath, database } = await setupServiceEnv();
  const store = createFilePublicSettingsStore(delivery, filePath);
  const service = createRuntimeSettingsService({ database, publicCopy: store });
  return { store, service };
}

test("supports review, rollback, explicit repair, and version pinning for in-flight work", async () => {
  const { store, service } = await setupFileService();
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
  const pinnedVersion = (await service.resolveVersion(staffTenantId))?.settingsVersion;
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
  expect((await service.resolveVersion(staffTenantId, pinnedVersion))?.settings.appName).toBe("Alpha");
  expect((await service.resolveVersion(staffTenantId, 2))?.settings.appName).toBe("Beta");
  expect((await service.resolveVersion(staffTenantId))?.settingsVersion).toBe(3);
  expect(await service.repairDelivery(operator, {})).toMatchObject({ status: "delivered", skippedAsStale: true });
}, 30_000);

test("refuses a publish that would turn off every sign-in method and keeps the published state", async () => {
  const { store, service } = await setupFileService();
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
  expect(await service.resolveVersion(staffTenantId)).toBeUndefined();
  expect((await service.getHistory(operator)).audit).toEqual([]);
}, 30_000);

function withLostNextCommit(database: Database) {
  let loseNext = false;
  const wrapped: Database = {
    ...database,
    async withTenant(id, run) {
      const result = await database.withTenant(id, run);
      // Lose the write acknowledgement, never the earlier read of the two catalogs.
      if (loseNext && typeof result === "object" && result !== null && "resultingVersion" in result) {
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

const expectedReviewedFields = [
  "appName",
  "artifactTypes",
  "theme",
  "navigation",
  "copy",
  "signIn",
  "uiLabels",
  "features",
  "localization",
  "deckLanguages",
  "personalInstructionsMaxLength",
  "displayNameMaxLength",
  "limits",
  "rateLimits",
  "branding",
  "termsVersion",
  "billing",
  "marketing",
  "checkoutPolling",
  "onboarding",
  "onboardingCopy",
  "creation",
];

test("reviews every product settings field the schema declares", async () => {
  const { service, operator } = await setupPublisher();
  const published = { appName: "Reviewed", artifactTypes: [{ key: "slides", label: "Decks", available: true }] };
  expect((await service.review(operator, { settings: published })).changedFields).toEqual(expectedReviewedFields);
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
  await expect(
    service.review(operator, { settings: { ...published, marketing: { recommendedPlan: "unknown" } } }),
  ).rejects.toBeInstanceOf(ValidationFailure);
}, 30_000);
