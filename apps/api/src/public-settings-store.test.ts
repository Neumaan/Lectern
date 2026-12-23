import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SETTINGS_SCHEMA_VERSION, defaultProductSettings, type PublishedSettingsEnvelope } from "@acme/config";
import { expect, test } from "vitest";
import {
  PublicSettingsUnavailableError,
  createFilePublicSettingsStore,
  initializePublicCopy,
} from "./public-settings-store.ts";

const makeEnvelope = (settingsVersion: number, appName: string): PublishedSettingsEnvelope => ({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  settingsVersion,
  settings: { appName, artifactTypes: [{ key: "slides", label: "Decks", available: true }] },
  publishedAt: "2026-12-23T10:05:00.000Z",
});

test("initializes envelope, prevents stale overwrites, and reports missing or invalid copies", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-store-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(filePath);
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
    await expect(store.read()).rejects.toBeInstanceOf(PublicSettingsUnavailableError);
    await rm(filePath);
    await expect(store.read()).rejects.toMatchObject({ reason: "MISSING_COPY" });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("preserves previous valid copy when delivery write fails", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-fail-"));
  const filePath = join(folder, "public-copy.json");
  try {
    await initializePublicCopy(filePath, defaultProductSettings, "2026-12-23T10:00:00.000Z");
    const failing = createFilePublicSettingsStore(filePath, () => Promise.reject(new Error("disk full")));
    expect(await failing.deliver(makeEnvelope(1, "ShouldNotLand"))).toEqual({ status: "pending_delivery" });
    expect((await failing.read()).settings.appName).toBe("Lectern");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("rejects invalid initialization input without creating a usable copy", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-copy-invalid-init-"));
  const filePath = join(folder, "public-copy.json");
  const store = createFilePublicSettingsStore(filePath);
  try {
    await expect(
      initializePublicCopy(filePath, { appName: "<bad>", artifactTypes: [] }, "2026-12-23T10:00:00.000Z"),
    ).rejects.toThrow();
    await expect(store.read()).rejects.toMatchObject({ reason: "MISSING_COPY" });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
