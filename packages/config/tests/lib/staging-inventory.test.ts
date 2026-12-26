import { expect, test } from "vitest";
import declared from "../../defaults/staging.json" with { type: "json" };
import { parseStagingDeclaration, stagingDeclaration } from "../../index.ts";

function failure(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : "non-error";
  }
  return "no error";
}

const { hostLabels, r2, workers, secrets } = declared;

test.each([
  ["a host label without the staging segment", { hostLabels: { ...hostLabels, api: "api" } }, "hostLabels.api"],
  [
    "a production bucket name",
    { r2: { ...r2, buckets: { ...r2.buckets, settings: "lectern-production-settings" } } },
    "r2.buckets.settings",
  ],
  [
    "a prod Worker name",
    { workers: { ...workers, workspace: { name: "lectern-workspace-staging-prod", main: "worker.ts" } } },
    "workers.workspace.name",
  ],
  [
    "a production Infisical environment",
    { infisical: { ...declared.infisical, environment: "production" } },
    "infisical.environment",
  ],
  ["two surfaces on one host", { hostLabels: { ...hostLabels, share: "staging" } }, "hostLabels"],
  [
    "both buckets under one name",
    { r2: { ...r2, buckets: { settings: r2.buckets.settings, tenantObjects: r2.buckets.settings } } },
    "r2.buckets",
  ],
  ["one Worker for both Cloudflare apps", { workers: { ...workers, workspace: workers.site } }, "workers"],
  [
    "a Render region other than Virginia",
    { render: { ...declared.render, region: "frankfurt" } },
    "render.region",
  ],
  [
    "the tenant-object credentials on the API",
    { secrets: { ...secrets, api: [...secrets.api, "TENANT_OBJECTS_R2_SECRET_ACCESS_KEY"] } },
    "secrets.api",
  ],
  [
    "the migration credentials on the API",
    { secrets: { ...secrets, api: [...secrets.api, "MIGRATION_DATABASE_URL"] } },
    "secrets.api",
  ],
])("refuses a declaration with %s", (_name, override, field) => {
  expect(failure(() => parseStagingDeclaration({ ...declared, ...override }))).toBe(
    `Invalid staging declaration. Fields: ${field}`,
  );
});

test("accepts the committed staging declaration", () => {
  expect(stagingDeclaration).toEqual(parseStagingDeclaration(declared));
  expect(stagingDeclaration.environment).toBe("staging");
  expect(stagingDeclaration.render.region).toBe("virginia");
});
