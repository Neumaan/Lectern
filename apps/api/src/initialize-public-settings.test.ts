import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultProductSettings } from "@acme/config";
import { afterEach, expect, onTestFinished, test } from "vitest";
import { settingsCredentials, startFakeR2Bucket } from "../../../tests/fakes/r2-bucket-server.ts";
import { runPublicSettingsInit } from "./initialize-public-settings.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createR2CopyStorage } from "./public-copy-storage.ts";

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

const stagingEnv = (binding: { endpoint: string; bucket: string }, settings: object) => ({
  APP_ENVIRONMENT: "staging",
  PRODUCT_SETTINGS_JSON: JSON.stringify(settings),
  PUBLIC_SETTINGS_R2_ENDPOINT: binding.endpoint,
  PUBLIC_SETTINGS_R2_BUCKET: binding.bucket,
  PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
  PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
});

test("a hosted init creates the R2 copy once and a repeat cannot overwrite it", async () => {
  const { server, binding } = await startFakeR2Bucket("public-settings", settingsCredentials);
  onTestFinished(() => server.close());
  const staging = (settings: object) => stagingEnv(binding, settings);
  const copy = createR2CopyStorage({ binding, ...loadOutboundBudgets({}).r2 });

  const first = recordingLogger();
  expect(await runPublicSettingsInit(staging(defaultProductSettings), first.logger, clock)).toBe(0);
  expect(first.entries.map((entry) => entry.bindings)).toEqual([{ status: "initialized", settingsVersion: 0 }]);
  const written = (await copy.get())?.body ?? "";
  expect(JSON.parse(written)).toMatchObject({ settingsVersion: 0, settings: { appName: "Lectern" } });

  const repeat = recordingLogger();
  const other = { appName: "Reseeded", artifactTypes: [{ key: "x", label: "X", available: true }] };
  expect(await runPublicSettingsInit(staging(other), repeat.logger, clock)).toBe(0);
  expect(repeat.entries.map((entry) => entry.bindings)).toEqual([{ status: "already_initialized" }]);
  expect((await copy.get())?.body).toBe(written);
  expect(server.objectKeys("public-settings")).toEqual(["public-settings.json"]);
  expect(JSON.stringify([first.entries, repeat.entries])).not.toContain(settingsCredentials.secretAccessKey);
});

test("a hosted init without the settings bucket names only the missing variables", async () => {
  const missing = recordingLogger();
  const env = {
    APP_ENVIRONMENT: "production",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "settings-copy-secret",
  };
  expect(await runPublicSettingsInit(env, missing.logger, clock)).toBe(1);
  expect(missing.entries.map((entry) => entry.message)).toEqual([
    "Public settings initialization failed: Invalid configuration. Fields: PUBLIC_SETTINGS_R2_ENDPOINT, PUBLIC_SETTINGS_R2_BUCKET, PUBLIC_SETTINGS_R2_ACCESS_KEY_ID",
  ]);
});

test("a hosted init that cannot reach the settings bucket names the failure without the signed URL", async () => {
  const { server, binding } = await startFakeR2Bucket("public-settings", settingsCredentials);
  server.failNext("PUT", 503);
  onTestFinished(() => server.close());
  const unreachable = recordingLogger();
  const env = stagingEnv(binding, defaultProductSettings);
  expect(await runPublicSettingsInit(env, unreachable.logger, clock)).toBe(1);
  expect(unreachable.entries.map((entry) => entry.message)).toEqual([
    "Public settings initialization failed: UpstreamFailure",
  ]);
  expect(server.objectKeys("public-settings")).toEqual([]);
});
