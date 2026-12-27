import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SETTINGS_SCHEMA_VERSION,
  defaultLimits,
  defaultProductSettings,
  limitsFor,
  type PublishedSettingsEnvelope,
} from "@acme/config";
import { expect, test } from "vitest";
import {
  PublicSettingsUnavailableError,
  createFilePublicSettingsStore,
  createPublicSettingsStore,
  initializePublicCopy,
} from "./public-settings-store.ts";
import { createFileCopyStorage } from "./public-copy-storage.ts";

const delivery = limitsFor("settingsDelivery", defaultLimits);

/** Records the error codes the store logs. */
function recordErrors() {
  const codes: string[] = [];
  return { codes, logger: { error: (bindings: { errCode: string }) => void codes.push(bindings.errCode) } };
}

const makeEnvelope = (settingsVersion: number, appName: string): PublishedSettingsEnvelope => ({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  settingsVersion,
  settings: { appName, artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  publishedAt: "2026-12-23T10:05:00.000Z",
});

test("initializes envelope, prevents stale overwrites, and reports missing or invalid copies", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-store-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(delivery, filePath);
  try {
    await expect(store.read()).rejects.toMatchObject({ reason: "MISSING_COPY" });
    await initializePublicCopy(filePath, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    expect((await store.read()).settings.appName).toBe("Lectern");

    expect(await store.deliver(makeEnvelope(2, "VersionTwo"))).toEqual({
      status: "delivered",
      activeVersion: 2,
      skippedAsStale: false,
    });
    expect(await store.deliver(makeEnvelope(1, "OldVersion"))).toEqual({
      status: "delivered",
      activeVersion: 2,
      skippedAsStale: true,
    });
    expect((await store.read()).settings.appName).toBe("VersionTwo");

    await writeFile(filePath, "{broken", "utf8");
    await expect(createFilePublicSettingsStore(delivery, filePath).read()).rejects.toBeInstanceOf(
      PublicSettingsUnavailableError,
    );
    await rm(filePath);
    await expect(createFilePublicSettingsStore(delivery, filePath).read()).rejects.toMatchObject({
      reason: "MISSING_COPY",
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

// A thrown write has an unknown outcome, so delivery never retries it, even with attempts to spare (D-039).
test("preserves previous valid copy when delivery write fails and never retries the failed write", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-fail-"));
  const filePath = join(folder, "public-copy.json");
  try {
    await initializePublicCopy(filePath, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    const storage = createFileCopyStorage(filePath);
    const errors = recordErrors();
    let puts = 0;
    const failing = createPublicSettingsStore(
      { maxAttempts: 3 },
      {
        get: () => storage.get(),
        put: () => {
          puts += 1;
          return Promise.reject(new Error("disk full"));
        },
      },
      errors.logger,
    );
    expect(await failing.deliver(makeEnvelope(1, "ShouldNotLand"))).toEqual({ status: "pending_delivery" });
    expect([puts, errors.codes]).toEqual([1, ["Error"]]);
    expect((await failing.read()).settings.appName).toBe("Lectern");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("rejects invalid initialization input without creating a usable copy", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-invalid-init-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(delivery, filePath);
  try {
    await expect(
      initializePublicCopy(filePath, { appName: "<bad>", artifactTypes: [] }, "2026-12-23T10:00:00.000Z"),
    ).rejects.toThrow();
    await expect(store.read()).rejects.toMatchObject({ reason: "MISSING_COPY" });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("initializes the copy explicitly once and a repeat leaves existing settings unchanged", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-init-once-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(delivery, filePath);
  try {
    expect(await initializePublicCopy(filePath, defaultProductSettings, "2026-12-23T10:00:00.000Z")).toEqual({
      status: "initialized",
      activeVersion: 0,
    });
    expect(await store.deliver(makeEnvelope(3, "Published"))).toMatchObject({
      status: "delivered",
      activeVersion: 3,
    });
    expect(
      await initializePublicCopy(
        filePath,
        { ...defaultProductSettings, appName: "Reseeded" },
        "2026-12-24T10:00:00.000Z",
      ),
    ).toEqual({ status: "already_initialized" });
    expect(await store.read()).toEqual(makeEnvelope(3, "Published"));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("treats an equal-version replay as delivered and refuses conflicting content for that version", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-replay-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(delivery, filePath);
  try {
    await initializePublicCopy(filePath, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    expect(await store.deliver(makeEnvelope(4, "Four"))).toEqual({
      status: "delivered",
      activeVersion: 4,
      skippedAsStale: false,
    });
    const written = await readFile(filePath, "utf8");
    expect(await store.deliver(makeEnvelope(4, "Four"))).toEqual({
      status: "delivered",
      activeVersion: 4,
      skippedAsStale: true,
    });
    expect(await store.deliver(makeEnvelope(4, "Impostor"))).toEqual({ status: "pending_delivery" });
    expect(await readFile(filePath, "utf8")).toBe(written);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("re-reads after losing a conditional write and keeps the newest version under racing deliveries", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-contention-"));
  const filePath = join(folder, "public-copy.json");
  const storage = createFileCopyStorage(filePath);
  try {
    await initializePublicCopy(storage, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    let competitorLanded = false;
    const contended = createPublicSettingsStore(delivery, {
      get: () => storage.get(),
      async put(body, condition) {
        if (!competitorLanded) {
          competitorLanded = true;
          await createPublicSettingsStore(delivery, storage).deliver(makeEnvelope(6, "Competitor"));
        }
        return storage.put(body, condition);
      },
    });
    expect(await contended.deliver(makeEnvelope(5, "Loser"))).toEqual({
      status: "delivered",
      activeVersion: 6,
      skippedAsStale: true,
    });

    const racers = [9, 7, 10, 8].map((version) =>
      createPublicSettingsStore(delivery, createFileCopyStorage(filePath)).deliver(
        makeEnvelope(version, `V${version}`),
      ),
    );
    await Promise.all(racers);
    const delayed = await createFilePublicSettingsStore(delivery, filePath).deliver(makeEnvelope(3, "Delayed"));
    expect(delayed).toEqual({ status: "delivered", activeVersion: 10, skippedAsStale: true });
    expect(await createFilePublicSettingsStore(delivery, filePath).read()).toEqual(makeEnvelope(10, "V10"));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("leaves delivery pending after bounded contention without changing the copy", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-bounded-"));
  const filePath = join(folder, "public-copy.json");
  const storage = createFileCopyStorage(filePath);
  try {
    await initializePublicCopy(storage, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    let attempts = 0;
    const errors = recordErrors();
    const alwaysContended = createPublicSettingsStore(
      { maxAttempts: 2 },
      {
        get: () => storage.get(),
        put: () => {
          attempts += 1;
          return Promise.resolve("precondition_failed" as const);
        },
      },
      errors.logger,
    );
    expect(await alwaysContended.deliver(makeEnvelope(2, "Never"))).toEqual({ status: "pending_delivery" });
    expect([attempts, errors.codes]).toEqual([2, ["CONTENDED_COPY"]]);
    expect((await createFilePublicSettingsStore(delivery, filePath).read()).settingsVersion).toBe(0);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("serves the last valid copy from memory only after a valid read and never moves back a version", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-warm-"));
  const filePath = join(folder, "public-copy.json");
  const storage = createFileCopyStorage(filePath);
  let storageOnline = true;
  const flaky = {
    get: () => (storageOnline ? storage.get() : Promise.reject(new Error("bucket unreachable"))),
    put: (body: string, condition: Parameters<typeof storage.put>[1]) => storage.put(body, condition),
  };
  try {
    storageOnline = false;
    await expect(createPublicSettingsStore(delivery, flaky).read()).rejects.toMatchObject({
      reason: "UNREADABLE_COPY",
    });
    storageOnline = true;
    await writeFile(filePath, JSON.stringify(makeEnvelope(4, "Four")));
    const warm = createPublicSettingsStore(delivery, flaky);
    expect((await warm.read()).settingsVersion).toBe(4);

    await writeFile(filePath, "{corrupt");
    expect(await warm.read()).toEqual(makeEnvelope(4, "Four"));
    await expect(createPublicSettingsStore(delivery, flaky).read()).rejects.toMatchObject({
      reason: "INVALID_COPY",
    });
    storageOnline = false;
    expect(await warm.read()).toEqual(makeEnvelope(4, "Four"));
    storageOnline = true;
    await writeFile(filePath, JSON.stringify(makeEnvelope(2, "Older")));
    expect(await warm.read()).toEqual(makeEnvelope(4, "Four"));
    await writeFile(filePath, JSON.stringify(makeEnvelope(5, "Repaired")));
    expect(await warm.read()).toEqual(makeEnvelope(5, "Repaired"));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
