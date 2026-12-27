import { expect, test } from "vitest";
import {
  parseSiteWorkerBindings,
  resolveEnvironment,
  stagingDeclaration,
  workerDeployment,
  type WorkerApp,
} from "../../index.ts";

const apps: readonly WorkerApp[] = ["site", "workspace", "keepAwake"];

test("deploys each Worker under its declared staging name and a different production name", () => {
  expect(apps.map((app) => workerDeployment(app, "staging").name)).toEqual([
    "lectern-site-staging",
    "lectern-workspace-staging",
    "lectern-keep-awake-staging",
  ]);
  expect(apps.map((app) => workerDeployment(app, "production").name)).toEqual([
    "lectern-site-production",
    "lectern-workspace-production",
    "lectern-keep-awake-production",
  ]);
  for (const app of apps) {
    expect(workerDeployment(app, "staging").name).toBe(stagingDeclaration.workers[app].name);
    const names = (["local", "ci", "staging", "production"] as const).map(
      (env) => workerDeployment(app, env).name,
    );
    expect(new Set(names).size, app).toBe(4);
  }
});

test("runs every environment's Worker on the declared compatibility date", () => {
  for (const environment of ["local", "staging", "production"] as const) {
    expect(workerDeployment("site", environment).compatibilityDate).toBe("2026-08-04");
  }
});

test("names the environment from APP_ENVIRONMENT, or from the profile when it is unset", () => {
  expect(resolveEnvironment({ APP_ENVIRONMENT: "staging" })).toBe("staging");
  expect(resolveEnvironment({ APP_ENVIRONMENT: "ci" })).toBe("ci");
  expect(resolveEnvironment({ APP_PROFILE: "local" })).toBe("local");
  expect(resolveEnvironment({})).toBe("production");
  expect(() => resolveEnvironment({ APP_ENVIRONMENT: "preview" })).toThrow("Invalid APP_ENVIRONMENT");
});

test("reads the site Worker's host, staging and release bindings, and refuses malformed ones", () => {
  const bindings = {
    PUBLIC_HOST: "staging.example.test",
    SHARE_HOST: "share-staging.example.test",
    API_ORIGIN: "https://api-staging.example.test",
    STAGING: "true",
  };
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  expect(parseSiteWorkerBindings({ ...bindings, RELEASE: release, ASSETS: {} })).toEqual({
    publicHost: "staging.example.test",
    shareHost: "share-staging.example.test",
    apiOrigin: "https://api-staging.example.test",
    staging: true,
    release,
  });
  const local = {
    PUBLIC_HOST: "127.0.0.1:4321",
    SHARE_HOST: "localhost:4321",
    API_ORIGIN: "http://127.0.0.1:8787",
    STAGING: "false",
    RELEASE: "",
  };
  expect(parseSiteWorkerBindings(local)).toMatchObject({ staging: false, release: undefined });
  for (const broken of [
    { RELEASE: "stage" },
    { STAGING: "yes" },
    { PUBLIC_HOST: "https://staging.example.test" },
    { API_ORIGIN: "https://api-staging.example.test/path" },
    { SHARE_HOST: "staging.example.test" },
  ]) {
    expect(
      () => parseSiteWorkerBindings({ ...bindings, RELEASE: release, ...broken }),
      JSON.stringify(broken),
    ).toThrow("Invalid site Worker bindings");
  }
  expect(() => parseSiteWorkerBindings(bindings)).toThrow("Invalid site Worker bindings: RELEASE.");
});

test("refuses site Worker bindings without the API origin", () => {
  const bindings = {
    PUBLIC_HOST: "127.0.0.1:4321",
    SHARE_HOST: "localhost:4321",
    STAGING: "false",
    RELEASE: "",
  };
  expect(() => parseSiteWorkerBindings(bindings)).toThrow("Invalid site Worker bindings: API_ORIGIN.");
});
