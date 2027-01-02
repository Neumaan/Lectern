import { defaultLimits, defaultProductSettings, limitsFor, localOrigins } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";
import { loadPublicSiteEnv, loadSiteWorkerEnv } from "./env.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

test("requires distinct HTTPS hosts in staging", () => {
  const env = {
    APP_ENVIRONMENT: "staging",
    PUBLIC_SITE_ORIGIN: "https://staging.example.test",
    PUBLIC_WORKSPACE_URL: "https://app-staging.example.test/app",
    PUBLIC_API_ORIGIN: "https://api-staging.example.test",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    RELEASE_IDENTITY: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  };
  expect(loadSiteWorkerEnv({ ...env, PUBLIC_SHARE_ORIGIN: "https://share-staging.example.test" })).toEqual({
    publicHost: "staging.example.test",
    shareHost: "share-staging.example.test",
    apiOrigin: "https://api-staging.example.test",
    staging: true,
    release: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
    worker: { name: "lectern-site-staging", compatibilityDate: "2026-08-04" },
  });
  expect(() =>
    loadSiteWorkerEnv({ ...env, PUBLIC_SHARE_ORIGIN: "https://share-staging.example.test", RELEASE_IDENTITY: "" }),
  ).toThrow("RELEASE_IDENTITY");
  for (const origin of ["https://staging.example.test:4439", "http://share-staging.example.test"]) {
    expect(() => loadSiteWorkerEnv({ ...env, PUBLIC_SHARE_ORIGIN: origin })).toThrow("PUBLIC_SHARE_ORIGIN");
  }
  for (const origin of ["https://app-staging.example.test", "https://api-staging.example.test"]) {
    expect(() => loadSiteWorkerEnv({ ...env, PUBLIC_SHARE_ORIGIN: origin })).toThrow("must use separate hosts");
  }
  expect(() =>
    loadSiteWorkerEnv({
      ...env,
      PUBLIC_SHARE_ORIGIN: "https://share-staging.example.test",
      PUBLIC_API_ORIGIN: "http://api-staging.example.test",
    }),
  ).toThrow("PUBLIC_API_ORIGIN must use HTTPS");
});

test("uses the local API origin and HTTP budget for the local Worker build", () => {
  const local = { APP_PROFILE: "local" };
  expect(loadSiteWorkerEnv(local).apiOrigin).toBe(localOrigins.api);
  expect(loadSiteWorkerEnv({ ...local, PUBLIC_API_ORIGIN: "http://127.0.0.1:9911" }).apiOrigin).toBe(
    "http://127.0.0.1:9911",
  );
  expect(loadPublicSiteEnv(local).http).toEqual(limitsFor("http", defaultLimits));
});

test("builds the staging and production site under different Worker names", () => {
  const hosted = (environment: string, label: string) => ({
    APP_ENVIRONMENT: environment,
    PUBLIC_SITE_ORIGIN: `https://${label}.example.test`,
    PUBLIC_SHARE_ORIGIN: `https://share-${label}.example.test`,
    PUBLIC_WORKSPACE_URL: `https://app-${label}.example.test/app`,
    PUBLIC_API_ORIGIN: `https://api-${label}.example.test`,
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    RELEASE_IDENTITY: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  });
  const staging = loadSiteWorkerEnv(hosted("staging", "staging")).worker;
  const production = loadSiteWorkerEnv(hosted("production", "www")).worker;
  expect(staging.name).toBe("lectern-site-staging");
  expect(production.name).toBe("lectern-site-production");
  expect(production.compatibilityDate).toBe(staging.compatibilityDate);
  expect(loadSiteWorkerEnv({ APP_PROFILE: "local" }).worker.name).toBe("lectern-site-local");
});

test("reads the published settings within the deployment's HTTP deadline", () => {
  expect(loadPublicSiteEnv({ APP_PROFILE: "local" }).runtimeConfigDeadlineMs).toBe(8_000);
  expect(loadPublicSiteEnv({ APP_PROFILE: "local", HTTP_DEADLINE_MS: "3000" }).runtimeConfigDeadlineMs).toBe(
    3_000,
  );
});

test("a hosted build has no default share or API origin to fall back to", () => {
  const hosted = {
    APP_ENVIRONMENT: "staging",
    PUBLIC_SITE_ORIGIN: "https://staging.example.test",
    PUBLIC_WORKSPACE_URL: "https://app-staging.example.test/app",
    PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
    RELEASE_IDENTITY: "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e",
  };
  const missing = "Invalid input: expected string, received undefined";
  expect(() => loadSiteWorkerEnv(hosted)).toThrow(missing);
  expect(() =>
    loadSiteWorkerEnv({ ...hosted, PUBLIC_SHARE_ORIGIN: "https://share-staging.example.test" }),
  ).toThrow(missing);
});

test("a local build refuses a share origin on the public site's host", () => {
  expect(() => loadSiteWorkerEnv({ APP_PROFILE: "local", PUBLIC_SHARE_ORIGIN: "http://127.0.0.1:4999" })).toThrow(
    "PUBLIC_SHARE_ORIGIN must use a separate host",
  );
  expect(loadSiteWorkerEnv({ APP_PROFILE: "local", PUBLIC_SHARE_ORIGIN: "http://localhost:4999" }).shareHost).toBe(
    "localhost:4999",
  );
});

test("reads the process environment when no environment is passed", () => {
  for (const name of ["APP_ENVIRONMENT", "PUBLIC_SITE_ORIGIN", "PUBLIC_SHARE_ORIGIN", "RELEASE_IDENTITY"]) {
    vi.stubEnv(name, undefined);
  }
  vi.stubEnv("APP_PROFILE", "local");
  vi.stubEnv("PUBLIC_API_ORIGIN", "http://127.0.0.1:9912");
  expect(loadSiteWorkerEnv()).toMatchObject({
    publicHost: "site.workspace.localhost:4321",
    shareHost: "localhost:4321",
    apiOrigin: "http://127.0.0.1:9912",
    staging: false,
  });
});

test("passes optional SUPPORT_EMAIL through loadPublicSiteEnv and leaves it undefined when unset", () => {
  expect(loadPublicSiteEnv({ APP_PROFILE: "local" }).supportEmail).toBeUndefined();
  expect(loadPublicSiteEnv({ APP_PROFILE: "local", SUPPORT_EMAIL: "support@example.test" }).supportEmail).toBe(
    "support@example.test",
  );
});
