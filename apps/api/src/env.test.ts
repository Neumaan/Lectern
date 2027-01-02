import { defaultProductSettings, parseProvidersEnv } from "@acme/config";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { loadApiEnv, loadDodoKey, loadPublicSettingsEnv, loadSettingsBucketEnv, loadUpstashEnv } from "./env.ts";

test("loads local API and database settings using the resolved profile", () => {
  const loaded = loadApiEnv({ APP_PROFILE: "local" });
  expect(loaded.api.profile).toBe("local");
  expect(loaded.database).toMatchObject({
    profile: "local",
    maxConnections: 4,
    connectTimeoutMs: 3_000,
    statementTimeoutMs: 5_000,
  });
  expect(loaded.database.appUrl).toContain("slides_local");
  expect(loaded.release).toBeUndefined();
});

test("loads the release identity the build was deployed from", () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  expect(loadApiEnv({ APP_PROFILE: "local", RELEASE_IDENTITY: release }).release).toBe(release);
  expect(() => loadApiEnv({ APP_PROFILE: "local", RELEASE_IDENTITY: "stage" })).toThrow("RELEASE_IDENTITY");
});

test("validates the operations tenant deployment setting", () => {
  const local = { APP_PROFILE: "local" };
  const tenant = "0199f0c0-0000-7000-8000-000000000005";
  expect(loadApiEnv(local).operationsTenantId).toBeUndefined();
  expect(loadApiEnv({ ...local, OPERATIONS_TENANT_ID: tenant }).operationsTenantId).toBe(tenant);
  expect(() => loadApiEnv({ ...local, OPERATIONS_TENANT_ID: "invalid" })).toThrow("Invalid OPERATIONS_TENANT_ID.");
});

test("requires the production adapter inputs when Clerk is selected", () => {
  const env = { APP_PROFILE: "local", AUTH_MODE: "clerk" };
  expect(() => loadApiEnv(env)).toThrow("CLERK_JWT_KEY, CLERK_SECRET_KEY, CLERK_ISSUER");
  expect(() => loadApiEnv({ ...env, AUTH_MODE: "fake" })).toThrow("AUTH_MODE");
});

test.each(["staging", "production"])(
  "%s rejects development controls before reading database settings",
  (name) => {
    const env = {
      APP_ENVIRONMENT: name,
      PORT: "3001",
      WORKSPACE_ORIGIN: "https://app.example.test",
      PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    };
    expect(() => loadApiEnv({ ...env, AUTH_MODE: "fake" })).toThrow("AUTH_MODE");
    expect(() => loadPublicSettingsEnv({ ...env, PUBLIC_SITE_ORIGIN: "http://site.example.test" })).toThrow(
      "PUBLIC_SITE_ORIGIN",
    );
  },
);

test("loads production API settings without requiring privileged migration credentials", () => {
  const loaded = loadApiEnv({
    APP_PROFILE: "production",
    HOST: "0.0.0.0",
    PORT: "3001",
    WORKSPACE_ORIGIN: "https://app.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    APP_DATABASE_URL: "postgresql://slides_app:secret@db.internal:5432/slides",
    DB_CONNECT_TIMEOUT_MS: "3000",
    DB_IDLE_TIMEOUT_MS: "10000",
    DB_STATEMENT_TIMEOUT_MS: "5000",
    DB_MAX_CONNECTIONS: "4",
  });
  expect(loaded.database.appUrl).toContain("slides_app");
  expect(loaded.database.maxConnections).toBe(4);
});

test("rejects invalid production database URLs without leaking secrets", () => {
  const secret = "hidden-token-value";
  const env = {
    APP_PROFILE: "production",
    HOST: "0.0.0.0",
    PORT: "3001",
    WORKSPACE_ORIGIN: "https://app.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    APP_DATABASE_URL: `invalid:${secret}`,
  };
  expect(() => loadApiEnv(env)).toThrow(
    expect.objectContaining({
      code: "VALIDATION_ERROR",
      fields: ["APP_DATABASE_URL"],
    }),
  );
  expect(() => loadApiEnv(env)).not.toThrow(secret);
});

test("validates public settings env requires an absolute copy path and valid origin", () => {
  const absolutePath = resolve("public-copy.json");
  expect(
    loadPublicSettingsEnv({
      PUBLIC_SETTINGS_COPY_FILE: absolutePath,
      PUBLIC_SITE_ORIGIN: "https://site.example.test",
    }),
  ).toEqual({
    PUBLIC_SETTINGS_COPY_FILE: absolutePath,
    PUBLIC_SITE_ORIGIN: "https://site.example.test",
  });
  expect(() => loadPublicSettingsEnv({ PUBLIC_SETTINGS_COPY_FILE: "relative/copy.json" })).toThrow();
  expect(() => loadPublicSettingsEnv({ PUBLIC_SITE_ORIGIN: "ftp://invalid.example" })).toThrow();
});

test("reads the private settings bucket binding from its own variables, all or none", () => {
  const settingsBucket = {
    PUBLIC_SETTINGS_R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com/",
    PUBLIC_SETTINGS_R2_BUCKET: "public-settings",
    PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: "settings-copy-key",
    PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "settings-copy-secret",
  };
  const tenantBucket = {
    TENANT_OBJECTS_R2_BUCKET: "tenant-objects",
    TENANT_OBJECTS_R2_ACCESS_KEY_ID: "tenant-key",
  };
  expect(loadSettingsBucketEnv({ APP_ENVIRONMENT: "staging", ...settingsBucket, ...tenantBucket })).toEqual({
    endpoint: "https://acct.r2.cloudflarestorage.com",
    bucket: "public-settings",
    credentials: { accessKeyId: "settings-copy-key", secretAccessKey: "settings-copy-secret" },
  });
  expect(loadSettingsBucketEnv({ APP_ENVIRONMENT: "staging", ...tenantBucket })).toBeUndefined();

  const partial = { PUBLIC_SETTINGS_R2_BUCKET: "public-settings", PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "leaked" };
  expect(() => loadSettingsBucketEnv(partial)).toThrow(
    "Invalid configuration. Fields: PUBLIC_SETTINGS_R2_ENDPOINT, PUBLIC_SETTINGS_R2_ACCESS_KEY_ID",
  );
  expect(() => loadSettingsBucketEnv(partial)).not.toThrow("leaked");
  const plainHttp = { ...settingsBucket, PUBLIC_SETTINGS_R2_ENDPOINT: "http://acct.r2.cloudflarestorage.com" };
  expect(() => loadSettingsBucketEnv(plainHttp)).toThrow("Fields: PUBLIC_SETTINGS_R2_ENDPOINT");
});

test("reads Upstash endpoint and secret token all or none without leaking the token", () => {
  const load = (env: NodeJS.ProcessEnv) => loadUpstashEnv(env, parseProvidersEnv(env).upstash.apiBaseUrl);
  expect(load({})).toBeUndefined();
  expect(
    load({
      APP_ENVIRONMENT: "staging",
      UPSTASH_API_BASE_URL: "https://example.upstash.io/",
      UPSTASH_REDIS_REST_TOKEN: "secret-upstash-token",
    }),
  ).toEqual({
    apiBaseUrl: "https://example.upstash.io",
    token: "secret-upstash-token",
  });
  expect(() => load({ UPSTASH_REDIS_REST_TOKEN: "leaked-token" })).toThrow(
    "Invalid configuration. Fields: UPSTASH_API_BASE_URL",
  );
  expect(() => load({ UPSTASH_REDIS_REST_TOKEN: "leaked-token" })).not.toThrow("leaked-token");
  expect(() => load({ UPSTASH_API_BASE_URL: "http://127.0.0.1:4012" })).toThrow(
    "Invalid configuration. Fields: UPSTASH_REDIS_REST_TOKEN",
  );
});

test("rejects live Dodo keys outside production and test keys in production without echoing them", () => {
  expect(loadDodoKey({ APP_ENVIRONMENT: "staging" })).toBeUndefined();
  for (const key of ["offline", "test_key_1", "dodo_test_key_1", "sk_test_key_1"]) {
    expect(loadDodoKey({ APP_PROFILE: "local", DODO_API_KEY: key })).toBe(key);
    expect(loadDodoKey({ APP_ENVIRONMENT: "staging", DODO_API_KEY: key })).toBe(key);
  }
  for (const key of ["live_key_1", "dodo_live_key_1", "sk_live_key_1"]) {
    expect(loadDodoKey({ APP_ENVIRONMENT: "production", DODO_API_KEY: key })).toBe(key);
  }
  for (const environment of ["local", "ci", "staging"]) {
    for (const key of ["live_canary_1", "dodo_live_canary_1", "sk_live_canary_1"]) {
      const env = { APP_ENVIRONMENT: environment, DODO_API_KEY: key };
      expect(() => loadDodoKey(env)).toThrow("Invalid configuration. Fields: DODO_API_KEY");
      expect(() => loadDodoKey(env)).not.toThrow("canary");
    }
  }
  for (const key of ["test_canary_1", "dodo_test_canary_1", "sk_test_canary_1"]) {
    for (const env of [
      { APP_ENVIRONMENT: "production", DODO_API_KEY: key },
      { APP_PROFILE: "production", DODO_API_KEY: key },
    ]) {
      expect(() => loadDodoKey(env)).toThrow("Invalid configuration. Fields: DODO_API_KEY");
      expect(() => loadDodoKey(env)).not.toThrow("canary");
    }
  }
});
