import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultProductSettings, SETTINGS_SCHEMA_VERSION } from "@acme/config";
import { expect, onTestFinished, test, vi } from "vitest";
import { z } from "zod";
import { loadOutboundBudgets } from "../../apps/api/src/outbound-budgets.ts";
import { createR2CopyStorage } from "../../apps/api/src/public-copy-storage.ts";
import { settingsCredentials, startFakeR2Bucket } from "../../tests/fakes/r2-bucket-server.ts";

const settingsInit = fileURLToPath(new URL("../settings/cli.ts", import.meta.url));
const apiEntry = fileURLToPath(new URL("../../apps/api/src/index.ts", import.meta.url));
const workspaceOrigin = "https://app-staging.example.test";
const databasePassword = "synced-runtime-password";

// The file `infisical export --env=staging --format=dotenv` writes. Nothing reads Infisical after the sync.
function writeSyncedEnvFile(folder: string, values: Record<string, string>) {
  const path = join(folder, "staging.env");
  writeFileSync(
    path,
    Object.entries(values)
      .map(([name, value]) => `${name}='${value}'\n`)
      .join(""),
  );
  return path;
}

function stagingValues(endpoint: string, bucket: string, port: number) {
  return {
    APP_ENVIRONMENT: "staging",
    HOST: "127.0.0.1",
    PORT: String(port),
    WORKSPACE_ORIGIN: workspaceOrigin,
    APP_DATABASE_URL: `postgresql://slides_app:${databasePassword}@pool.staging.example.test/slides_staging`,
    APP_DATABASE_TARGET: "pool.staging.example.test/slides_staging",
    DB_CONNECT_TIMEOUT_MS: "250",
    DB_IDLE_TIMEOUT_MS: "1000",
    DB_STATEMENT_TIMEOUT_MS: "1000",
    DB_MAX_CONNECTIONS: "2",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    PUBLIC_SETTINGS_R2_ENDPOINT: endpoint,
    PUBLIC_SETTINGS_R2_BUCKET: bucket,
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
  };
}

// Only what Node needs to run: no inherited Infisical token, CLI session or provider variable.
const bareEnv = () => ({ PATH: process.env["PATH"] ?? "", SystemRoot: process.env["SystemRoot"] ?? "" });

function runNode(args: readonly string[], platform: Readonly<Record<string, string>> = {}) {
  const child = spawn(process.execPath, args, { env: { ...bareEnv(), ...platform } });
  const output = { text: "" };
  child.stdout.on("data", (chunk: Buffer) => (output.text += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (output.text += chunk.toString()));
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve));
  return { child, output, exited };
}

async function freePort() {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return typeof address === "object" && address !== null ? address.port : 0;
}

function getText(port: number, path: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = get(
      { host: "127.0.0.1", port, path, headers: { origin: workspaceOrigin }, timeout: 2_000 },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => (body += chunk.toString()));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on("error", reject);
  });
}

// Stands in for a later settings publication: replaces the copy with a newer version under If-Match.
async function publishVersion(
  copy: ReturnType<typeof createR2CopyStorage>,
  settingsVersion: number,
  appName: string,
) {
  const current = await copy.get();
  const newer = {
    schemaVersion: SETTINGS_SCHEMA_VERSION,
    settingsVersion,
    settings: { ...defaultProductSettings, appName },
    publishedAt: "2026-12-26T09:00:00.000Z",
  };
  expect(await copy.put(JSON.stringify(newer), { ifMatch: current?.etag ?? "" })).toBe("written");
}

test("staging preparation from a synced env file keeps a newer copy and the API starts without Infisical", async () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-synced-env-"));
  const { server, binding } = await startFakeR2Bucket("public-settings", settingsCredentials);
  onTestFinished(async () => {
    await server.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const port = await freePort();
  const envFile = writeSyncedEnvFile(folder, stagingValues(binding.endpoint, binding.bucket, port));

  const first = runNode([`--env-file=${envFile}`, settingsInit]);
  expect([await first.exited, first.output.text.includes('"status":"initialized"')]).toEqual([0, true]);

  const copy = createR2CopyStorage({ binding, ...loadOutboundBudgets({}).r2 });
  await publishVersion(copy, 3, "Published v3");
  const published = (await copy.get())?.body;

  const repeat = runNode([`--env-file=${envFile}`, settingsInit]);
  expect([await repeat.exited, repeat.output.text.includes('"status":"already_initialized"')]).toEqual([0, true]);
  expect((await copy.get())?.body).toBe(published);

  // Render, not the synced file, supplies the deployed commit.
  const api = runNode([`--env-file=${envFile}`, apiEntry], { RENDER_GIT_COMMIT: "a".repeat(40) });
  onTestFinished(() => void api.child.kill());
  await vi.waitFor(async () => expect((await getText(port, "/healthz")).status).toBe(200), { timeout: 15_000 });
  const bootstrap = await getText(port, "/rpc/workspace/bootstrap");
  const projected = z.object({ json: z.object({ appName: z.string() }) }).parse(JSON.parse(bootstrap.body));
  expect([bootstrap.status, projected.json.appName]).toEqual([200, "Published v3"]);

  const logs = [first.output.text, repeat.output.text, api.output.text].join("");
  for (const secret of [databasePassword, settingsCredentials.secretAccessKey, binding.endpoint]) {
    expect(logs).not.toContain(secret);
  }
  expect(server.objectKeys("public-settings")).toEqual(["public-settings.json"]);
}, 60_000);
