import { expect, test } from "vitest";
import { resolveEnvironment, stagingDeclaration, workerDeployment, type WorkerApp } from "../../index.ts";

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
