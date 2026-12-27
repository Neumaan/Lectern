import { defaultLimits, limitsFor, parseReleaseIdentity, parseWebEnv, stagingDeclaration } from "@acme/config";
import { parseDatabaseEnv } from "@acme/db";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { loadApiEnv, loadSettingsBucketEnv } from "../../apps/api/src/env.ts";
import { livenessPath as apiLivenessPath, readinessPath } from "../../apps/api/src/probes.ts";
import { livenessPath as keepAwakePath } from "../../apps/site/src/keep-awake/worker.ts";
import { loadSiteWorkerEnv } from "../../apps/site/src/env.ts";
import { loadWorkspaceWorkerEnv } from "../../apps/web/worker.ts";
import { definitionFiles, deployArguments, renderBlueprint, renderWranglerConfig } from "./definitions.ts";
import { build, inventory, issuerHost, parseJsonc, targetEnv, workerDeploy } from "./staging-fixture.ts";

test("keeps the committed definitions identical to the staging declaration", () => {
  for (const [path, contents] of Object.entries(definitionFiles(stagingDeclaration))) {
    expect(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"), path).toBe(contents);
  }
});

test("leaves the release identity to each deploy instead of fixing it in a definition or target", () => {
  for (const contents of Object.values(definitionFiles(stagingDeclaration))) {
    expect(contents).not.toMatch(/RELEASE|RENDER_GIT_COMMIT|\b[0-9a-f]{40}\b/u);
  }
  for (const target of Object.values(inventory.targets)) {
    expect(Object.keys(target.env)).not.toContain("RELEASE_IDENTITY");
    expect(target.secrets).not.toContain("RELEASE_IDENTITY");
  }
});

test("declares a free Virginia Render service with a health check, manual deploys and no hosted values", () => {
  const blueprint = renderBlueprint(stagingDeclaration);
  for (const line of ["region: virginia", "plan: free", "healthCheckPath: /healthz", 'autoDeployTrigger: "off"']) {
    expect(blueprint).toContain(`    ${line}\n`);
  }
  expect(blueprint.match(/^  - type: web$/gmu)).toHaveLength(1);
  const definition = blueprint.replace(/^#.*\n/gmu, "");
  expect(definition).not.toMatch(/owner-domain|probe|neon\.tech|clerk\.accounts|\bprod(?:uction)?\b/iu);
  const declared = [...blueprint.matchAll(/- key: (\w+)\n\s+(\w+): (.+)/gu)].map(([, key, kind, value]) => [
    key,
    kind,
    value,
  ]);
  const constants = {
    APP_ENVIRONMENT: "staging",
    DB_CONNECT_TIMEOUT_MS: `"${defaultLimits.dbConnectTimeoutMs}"`,
    DB_IDLE_TIMEOUT_MS: `"${defaultLimits.dbIdleTimeoutMs}"`,
    DB_STATEMENT_TIMEOUT_MS: `"${defaultLimits.dbStatementTimeoutMs}"`,
    DB_MAX_CONNECTIONS: `"${defaultLimits.dbMaxConnections}"`,
    AUTH_MODE: "clerk",
    OPERATOR_HARNESS: '"false"',
    PUBLIC_SETTINGS_R2_BUCKET: "lectern-staging-settings",
  };
  expect(declared.filter(([, kind]) => kind === "value")).toEqual(
    Object.entries(constants).map(([key, value]) => [key, "value", value]),
  );
  const prompted = declared.filter(([, kind]) => kind === "sync").map(([key]) => key);
  expect(prompted).toEqual(
    [...Object.keys(inventory.targets.api.env), ...inventory.targets.api.secrets].filter(
      (key) => !(key in constants),
    ),
  );
});

test("health-checks and keeps awake only the API's process liveness, never readiness", () => {
  expect(stagingDeclaration.render.healthCheckPath).toBe("/healthz");
  expect(apiLivenessPath).toBe(stagingDeclaration.render.healthCheckPath);
  expect(keepAwakePath).toBe(stagingDeclaration.render.healthCheckPath);
  expect(readinessPath).not.toBe(keepAwakePath);
});

test("gives each Worker definition staging names without public dev or preview URLs", () => {
  const site = parseJsonc(renderWranglerConfig(stagingDeclaration, "site"));
  expect(site).toMatchObject({
    name: "lectern-site-staging",
    workers_dev: false,
    preview_urls: false,
    assets: { binding: "ASSETS", run_worker_first: true, not_found_handling: "404-page" },
    vars: { STAGING: "true" },
  });
  const workspace = parseJsonc(renderWranglerConfig(stagingDeclaration, "workspace"));
  expect(workspace).toMatchObject({
    name: "lectern-workspace-staging",
    assets: { run_worker_first: true, html_handling: "none" },
    vars: { APP_ENVIRONMENT: "staging" },
  });
  expect(JSON.stringify([site, workspace])).not.toContain("routes");
});

test("defines the keep-awake Worker as a staging Cron Worker whose vars repeat the config defaults", () => {
  expect(parseJsonc(renderWranglerConfig(stagingDeclaration, "keepAwake"))).toEqual({
    name: "lectern-keep-awake-staging",
    main: "worker.ts",
    compatibility_date: stagingDeclaration.workers.compatibilityDate,
    workers_dev: false,
    preview_urls: false,
    triggers: { crons: ["*/5 * * * *"] },
    vars: {
      APP_ENVIRONMENT: "staging",
      KEEP_AWAKE_DEADLINE_MS: "10000",
      RENDER_MONTHLY_INSTANCE_HOURS: "750",
      RENDER_IDLE_SUSPEND_MINUTES: "15",
    },
    observability: { enabled: true },
  });
  expect(Object.keys(definitionFiles(stagingDeclaration))).toContain("apps/site/src/keep-awake/wrangler.jsonc");
});

test("adds the owner's custom domains, host variables and the deployed revision only when deploying", () => {
  expect(deployArguments(inventory, "site", workerDeploy, () => true)).toEqual([
    "--domain",
    "staging.owner-domain.example",
    "--domain",
    "share-staging.owner-domain.example",
    "--var",
    "PUBLIC_HOST:staging.owner-domain.example",
    "--var",
    "SHARE_HOST:share-staging.owner-domain.example",
    "--var",
    "API_ORIGIN:https://api-staging.owner-domain.example",
    "--var",
    `RELEASE:${build}`,
  ]);
  expect(deployArguments(inventory, "workspace", workerDeploy, () => true)).toEqual([
    "--domain",
    "app-staging.owner-domain.example",
    "--var",
    "API_ORIGIN:https://api-staging.owner-domain.example",
    "--var",
    `RELEASE:${build}`,
  ]);
  // The keep-awake Worker reads no release identity, so its deploy neither requires one nor sets RELEASE.
  for (const deploy of [workerDeploy, {}]) {
    expect(deployArguments(inventory, "keepAwake", deploy, () => true)).toEqual([
      "--var",
      "KEEP_AWAKE_TARGET_ORIGIN:https://api-staging.owner-domain.example",
    ]);
  }
  expect(() => deployArguments(inventory, "site", {}, () => true)).toThrow("Invalid RELEASE_IDENTITY");
  expect(() => deployArguments(inventory, "site", { RELEASE_IDENTITY: "stage" }, () => true)).toThrow(
    "Invalid RELEASE_IDENTITY",
  );
  expect(() => deployArguments(inventory, "workspace", workerDeploy, () => false)).toThrow(
    "The workspace Worker entry apps/web/worker.ts does not exist. Refusing to deploy assets without the access check.",
  );
});

test("supplies every variable the API, migration, site and workspace parsers require", () => {
  // Render supplies PORT and the deployed commit to every web service.
  const api = loadApiEnv({ ...targetEnv("api"), PORT: "10000", RENDER_GIT_COMMIT: build });
  expect(api.release).toBe(build);
  expect(api.api.workspaceOrigin).toBe(inventory.origins.workspace);
  expect(api.clerk?.issuer).toBe(`https://${issuerHost}`);
  expect(loadSettingsBucketEnv(targetEnv("api"), true)?.bucket).toBe("lectern-staging-settings");
  const migration = parseDatabaseEnv(targetEnv("migration"));
  expect(new URL(migration.migrationUrl).hostname).toBe("ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech");
  expect(new URL(migration.appUrl).hostname).toBe("ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech");
  expect(migration.migrationLock).toEqual(limitsFor("migrationLock", defaultLimits));
  // Each Worker builds and deploys in one job, so its build and its RELEASE binding read the same revision.
  expect(loadSiteWorkerEnv({ ...targetEnv("site"), ...workerDeploy })).toEqual({
    publicHost: inventory.hosts.site,
    shareHost: inventory.hosts.guest,
    apiOrigin: inventory.origins.api,
    staging: true,
    release: build,
    // The Worker build and its staging definition share one name and runtime date.
    worker: { name: "lectern-site-staging", compatibilityDate: stagingDeclaration.workers.compatibilityDate },
  });
  const workspace = { ...targetEnv("workspace"), ...workerDeploy };
  expect(parseWebEnv(workspace).apiOrigin).toBe(inventory.origins.api);
  expect(parseReleaseIdentity(workspace)).toBe(build);
  // The workspace Worker reads its committed vars and the deploy's host and RELEASE flags at runtime.
  const workspaceWorker = { APP_ENVIRONMENT: "staging", ...inventory.workers.workspace.vars, RELEASE: build };
  expect(loadWorkspaceWorkerEnv(workspaceWorker)).toMatchObject({
    apiOrigin: inventory.origins.api,
    release: build,
  });
  for (const app of ["site", "workspace"] as const) {
    expect(deployArguments(inventory, app, workerDeploy, () => true).slice(-2)).toEqual([
      "--var",
      `RELEASE:${build}`,
    ]);
  }
});
