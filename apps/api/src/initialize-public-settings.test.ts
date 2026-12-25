import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultProductSettings } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { runPublicSettingsInit } from "./initialize-public-settings.ts";

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function isolatedCopyPath() {
  const folder = await mkdtemp(join(tmpdir(), "slides-settings-init-"));
  folders.push(folder);
  return join(folder, "public-copy.json");
}

function recordingLogger() {
  const entries: Array<{ level: "info" | "error"; bindings: object; message: string }> = [];
  return {
    entries,
    logger: {
      info: (bindings: object, message: string) => entries.push({ level: "info", bindings, message }),
      error: (bindings: object, message: string) => entries.push({ level: "error", bindings, message }),
    },
  };
}

const clock = () => new Date("2026-12-25T09:00:00.000Z");

const localInit = (path: string, extra: NodeJS.ProcessEnv = {}) => ({
  APP_PROFILE: "local",
  PUBLIC_SETTINGS_COPY_FILE: path,
  ...extra,
});

test("initializes isolated storage once and a repeat with other settings leaves it unchanged", async () => {
  const path = await isolatedCopyPath();
  const first = recordingLogger();
  expect(await runPublicSettingsInit(localInit(path), first.logger, clock)).toBe(0);
  expect(first.entries).toEqual([
    {
      level: "info",
      bindings: { status: "initialized", settingsVersion: 0 },
      message: "Public settings copy initialized",
    },
  ]);
  const written = await readFile(path, "utf8");
  expect(JSON.parse(written)).toEqual({
    schemaVersion: 1,
    settingsVersion: 0,
    settings: defaultProductSettings,
    publishedAt: "2026-12-25T09:00:00.000Z",
  });

  const repeat = recordingLogger();
  const reseed = JSON.stringify({
    appName: "Reseeded",
    artifactTypes: [{ key: "x", label: "X", available: true }],
  });
  expect(
    await runPublicSettingsInit(localInit(path, { PRODUCT_SETTINGS_JSON: reseed }), repeat.logger, clock),
  ).toBe(0);
  expect(repeat.entries).toEqual([
    {
      level: "info",
      bindings: { status: "already_initialized" },
      message: "Public settings copy already exists; left unchanged",
    },
  ]);
  expect(await readFile(path, "utf8")).toBe(written);
});

test("refuses hosted file targets and invalid settings without creating a copy", async () => {
  const path = await isolatedCopyPath();
  const hosted = recordingLogger();
  const staging = {
    APP_ENVIRONMENT: "staging",
    PUBLIC_SETTINGS_COPY_FILE: path,
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
  };
  expect(await runPublicSettingsInit(staging, hosted.logger, clock)).toBe(1);
  expect(hosted.entries).toEqual([
    {
      level: "error",
      bindings: {},
      message: "Public settings initialization failed: Invalid configuration. Fields: PUBLIC_SETTINGS_COPY_FILE",
    },
  ]);

  const invalid = recordingLogger();
  const env = localInit(path, { PRODUCT_SETTINGS_JSON: "{secret-token" });
  expect(await runPublicSettingsInit(env, invalid.logger, clock)).toBe(1);
  expect(JSON.stringify(invalid.entries)).not.toContain("secret-token");
  expect(existsSync(path)).toBe(false);
});
