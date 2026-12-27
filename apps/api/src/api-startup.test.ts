import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { afterEach, expect, test } from "vitest";
import { createFakeR2Server, settingsCredentials } from "../../../tests/fakes/r2-bucket-server.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { loadApiStartup } from "./api-startup.ts";
import { createApi } from "./index.ts";
import { runPublicSettingsInit } from "./initialize-public-settings.ts";

const publisher = {
  kind: "staff" as const,
  tenantId: tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1"),
  userId: userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001"),
  permissions: ["config:history" as const, "config:publish" as const],
};
const settings = { appName: "LiveBrand", artifactTypes: [{ key: "slides", label: "Slides", available: true }] };
const quietLogger = { info() {}, error() {} };
const r2 = createFakeR2Server({
  now: () => Date.now(),
  buckets: [{ name: "public-settings", credentials: settingsCredentials }],
});
const cleanup: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
  await r2.close();
});

/** Builds the API from the environment alone, as `start` does, with a migrated database and the operator harness. */
async function startFromEnv(overrides: NodeJS.ProcessEnv) {
  const env = {
    APP_PROFILE: "local",
    PUBLIC_SETTINGS_R2_ENDPOINT: await r2.start(),
    PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: settingsCredentials.accessKeyId,
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: settingsCredentials.secretAccessKey,
    ...overrides,
  };
  expect(await runPublicSettingsInit(env, quietLogger)).toBe(0);
  const startup = loadApiStartup(env);
  const api = createApi(undefined, {
    ...startup.options,
    database: await createMigratedPgliteDatabase(),
    operatorHarness: { enabled: true, resolveActor: () => publisher },
  });
  cleanup.push(() => api.close());
  return api;
}

// Each refused write is a conditional PUT that R2 answered 412, so the write did not happen and a retry is safe.
test.each([
  ["the limits.json delivery attempts", {}, 2, { status: 200, puts: 3, appName: "LiveBrand" }],
  [
    "fewer delivery attempts",
    { SETTINGS_DELIVERY_MAX_ATTEMPTS: "2" },
    2,
    { status: 202, puts: 2, appName: "Lectern" },
  ],
  [
    "a single delivery attempt",
    { SETTINGS_DELIVERY_MAX_ATTEMPTS: "1" },
    1,
    { status: 202, puts: 1, appName: "Lectern" },
  ],
  [
    "more delivery attempts",
    { SETTINGS_DELIVERY_MAX_ATTEMPTS: "4" },
    3,
    { status: 200, puts: 4, appName: "LiveBrand" },
  ],
] as const)(
  "delivers published settings within %s from the environment",
  async (_label, env, refused, expected) => {
    const api = await startFromEnv(env);
    const putsBefore = r2.requests.filter((entry) => entry.method === "PUT").length;
    for (let refusal = 0; refusal < refused; refusal += 1) r2.failNext("PUT", 412);

    const publish = await api.inject({
      method: "POST",
      url: "/internal/config/publish",
      payload: { expectedVersion: 0, idempotencyKey: "delivery-budget", settings },
    });

    expect(publish.statusCode).toBe(expected.status);
    expect(r2.requests.filter((entry) => entry.method === "PUT").length - putsBefore).toBe(expected.puts);
    const bootstrap = await api.inject({ method: "GET", url: "/rpc/workspace/bootstrap" });
    expect(bootstrap.json()).toEqual({
      json: { appName: expected.appName, artifactTypes: [{ key: "slides", label: "Slides" }] },
    });
  },
  30_000,
);

test("refuses settings delivery attempts outside the limits.json bounds", () => {
  expect(() => loadApiStartup({ APP_PROFILE: "local", SETTINGS_DELIVERY_MAX_ATTEMPTS: "11" })).toThrow(
    "Invalid SETTINGS_DELIVERY_MAX_ATTEMPTS. Supply an integer from 1 to 10.",
  );
});
