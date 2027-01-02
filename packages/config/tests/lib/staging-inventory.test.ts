import { expect, test } from "vitest";
import {
  defaultProviders,
  localOrigins,
  parseStagingDeclaration,
  parseStagingInventory,
  stagingApiConstants,
  stagingApiDerivedVariables,
  stagingDeclaration,
} from "../../index.ts";

const issuerHost = "quiet-owl-12.clerk.accounts.dev";
const inputs = {
  STAGING_BASE_DOMAIN: "owner-domain.example",
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  NEON_STAGING_HOST: "ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech",
  NEON_STAGING_DATABASE: "lectern_staging",
  CLERK_STAGING_ISSUER: `https://${issuerHost}`,
  CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa(`${issuerHost}$`)}`,
};

function failure(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : "non-error";
  }
  return "no error";
}

test("derives the four staging hosts and origins from the base domain", () => {
  const inventory = parseStagingInventory(inputs);
  expect(inventory.hosts).toEqual({
    site: "staging.owner-domain.example",
    guest: "share-staging.owner-domain.example",
    workspace: "app-staging.owner-domain.example",
    api: "api-staging.owner-domain.example",
  });
  expect(inventory.origins.workspace).toBe("https://app-staging.owner-domain.example");
  expect(inventory.origins.guest).toBe("https://share-staging.owner-domain.example");
  expect(inventory.workers.site.routes).toEqual([
    "staging.owner-domain.example",
    "share-staging.owner-domain.example",
  ]);
  expect(inventory.workers.workspace.routes).toEqual(["app-staging.owner-domain.example"]);
  expect(inventory.workers.site.vars).toEqual({
    PUBLIC_HOST: "staging.owner-domain.example",
    SHARE_HOST: "share-staging.owner-domain.example",
    API_ORIGIN: "https://api-staging.owner-domain.example",
  });
  expect(inventory.workers.keepAwake).toEqual({
    name: "lectern-keep-awake-staging",
    main: "worker.ts",
    crons: ["*/5 * * * *"],
    routes: [],
    vars: { KEEP_AWAKE_TARGET_ORIGIN: "https://api-staging.owner-domain.example" },
  });
});

test("derives two private buckets on the account endpoint and pooled runtime and direct migration targets", () => {
  const inventory = parseStagingInventory(inputs);
  const endpoint = "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com";
  expect(inventory.buckets).toEqual({
    settings: { name: "lectern-staging-settings", endpoint },
    tenantObjects: { name: "lectern-staging-tenant-objects", endpoint },
  });
  expect(inventory.targets.api.env["APP_DATABASE_TARGET"]).toBe(
    "ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech/lectern_staging",
  );
  expect(inventory.targets.migration.env["MIGRATION_DATABASE_TARGET"]).toBe(
    "ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech/lectern_staging",
  );
  // Only migration runners take the advisory lock, so only their target carries its settings.
  expect(inventory.targets.migration.env).toMatchObject({
    MIGRATION_LOCK_KEY: "8421513",
    MIGRATION_LOCK_TIMEOUT_MS: "30000",
    MIGRATION_LOCK_RETRY_MS: "250",
  });
  expect(Object.keys(inventory.targets.api.env).filter((name) => name.startsWith("MIGRATION_"))).toEqual([]);
  expect(inventory.targets.api.secrets).not.toContain("MIGRATION_DATABASE_URL");
  expect(inventory.targets.api.secrets).not.toContain("TENANT_OBJECTS_R2_SECRET_ACCESS_KEY");
  expect(inventory.targets.api.secrets).toEqual(
    expect.arrayContaining([
      "UPSTASH_API_BASE_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "DODO_API_KEY",
      "DODO_WEBHOOK_SIGNING_SECRET",
      "BREVO_API_KEY",
      "BREVO_SENDER_NAME",
      "BREVO_SENDER_EMAIL",
    ]),
  );
});

test("gives every target the staging environment and the matching public origins", () => {
  const { targets } = parseStagingInventory(inputs);
  for (const target of Object.values(targets)) expect(target.env["APP_ENVIRONMENT"]).toBe("staging");
  expect(targets.api.env).toMatchObject({
    AUTH_MODE: "clerk",
    WORKSPACE_ORIGIN: "https://app-staging.owner-domain.example",
    PUBLIC_SITE_ORIGIN: "https://staging.owner-domain.example",
    CLERK_ISSUER: `https://${issuerHost}`,
    PUBLIC_SETTINGS_R2_BUCKET: "lectern-staging-settings",
  });
  expect(targets.site.env).toMatchObject({
    PUBLIC_SHARE_ORIGIN: "https://share-staging.owner-domain.example",
    PUBLIC_WORKSPACE_URL: "https://app-staging.owner-domain.example/app",
    PUBLIC_API_ORIGIN: "https://api-staging.owner-domain.example",
  });
  expect(targets.workspace.env).toMatchObject({
    VITE_API_ORIGIN: "https://api-staging.owner-domain.example",
    VITE_CLERK_PUBLISHABLE_KEY: inputs.CLERK_STAGING_PUBLISHABLE_KEY,
  });
  expect(targets.objects.env["TENANT_OBJECTS_R2_BUCKET"]).toBe("lectern-staging-tenant-objects");
});

test("gives the API exactly the declared constants and the declared input-derived variables", () => {
  const { env } = parseStagingInventory({
    ...inputs,
    STAGING_OPERATIONS_TENANT_ID: "0199f0c0-0000-7000-8000-000000000005",
  }).targets.api;
  const constants = stagingApiConstants(stagingDeclaration);
  expect(env).toMatchObject(constants);
  expect(Object.keys(env).filter((name) => !(name in constants))).toEqual(stagingApiDerivedVariables);
});

test("provides the operations tenant only to the staging API and migration runner", () => {
  const tenant = "0199f0c0-0000-7000-8000-000000000005";
  const { targets } = parseStagingInventory({ ...inputs, STAGING_OPERATIONS_TENANT_ID: tenant });
  expect(targets.api.env["OPERATIONS_TENANT_ID"]).toBe(tenant);
  expect(targets.migration.env["OPERATIONS_TENANT_ID"]).toBe(tenant);
  expect(targets.workspace.env["OPERATIONS_TENANT_ID"]).toBeUndefined();
  expect(failure(() => parseStagingInventory({ ...inputs, STAGING_OPERATIONS_TENANT_ID: "invalid" }))).toBe(
    "Invalid staging inventory. Fields: STAGING_OPERATIONS_TENANT_ID",
  );
});

test("syncs the verified proxy allowlist only to the API and trusts no proxy by default", () => {
  expect(parseStagingInventory(inputs).targets.api.env["API_TRUST_PROXY"]).toBe("false");
  const { targets } = parseStagingInventory({ ...inputs, STAGING_API_TRUST_PROXY: "10.23.4.5, fd00::/8" });
  expect(targets.api.env["API_TRUST_PROXY"]).toBe("10.23.4.5,fd00::/8");
  expect(targets.workspace.env["API_TRUST_PROXY"]).toBeUndefined();
  expect(failure(() => parseStagingInventory({ ...inputs, STAGING_API_TRUST_PROXY: "0.0.0.0/0" }))).toBe(
    "Invalid staging inventory. Fields: STAGING_API_TRUST_PROXY",
  );
});

test("requires the base domain and names missing inputs without echoing values", () => {
  const message = failure(() => parseStagingInventory({ ...inputs, STAGING_BASE_DOMAIN: undefined }));
  expect(message).toBe("Invalid staging inventory. Fields: STAGING_BASE_DOMAIN");
  for (const domain of ["https://owner-domain.example", "localhost", "203.0.113.9", "Owner.Example", "example"]) {
    const rejected = failure(() => parseStagingInventory({ ...inputs, STAGING_BASE_DOMAIN: domain }));
    expect(rejected).toBe("Invalid staging inventory. Fields: STAGING_BASE_DOMAIN");
  }
  const secretLooking = failure(() =>
    parseStagingInventory({ ...inputs, CLOUDFLARE_ACCOUNT_ID: "private-value" }),
  );
  expect(secretLooking).not.toContain("private-value");
});

test.each([
  [
    "a production Clerk key",
    { CLERK_STAGING_PUBLISHABLE_KEY: `pk_live_${btoa(`${issuerHost}$`)}` },
    "CLERK_STAGING_PUBLISHABLE_KEY",
  ],
  [
    "a key from another Clerk instance",
    { CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa("other.clerk.accounts.dev$")}` },
    "CLERK_STAGING_PUBLISHABLE_KEY",
  ],
  [
    "a production Clerk issuer",
    { CLERK_STAGING_ISSUER: "https://clerk.owner-domain.example" },
    "CLERK_STAGING_ISSUER, CLERK_STAGING_PUBLISHABLE_KEY",
  ],
  [
    "a Neon host outside Virginia",
    { NEON_STAGING_HOST: "ep-quiet-field-a1b2c3.eu-central-1.aws.neon.tech" },
    "NEON_STAGING_HOST",
  ],
  [
    "a pooled Neon host as the direct host",
    { NEON_STAGING_HOST: "ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech" },
    "NEON_STAGING_HOST",
  ],
])("rejects %s", (_name, override, field) => {
  expect(failure(() => parseStagingInventory({ ...inputs, ...override }))).toBe(
    `Invalid staging inventory. Fields: ${field}`,
  );
});

const declared = stagingDeclaration;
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
    { workers: { ...workers, workspace: { ...workers.workspace, name: "lectern-workspace-staging-prod" } } },
    "workers.workspace.name",
  ],
  [
    "a production Infisical environment",
    { infisical: { ...declared.infisical, environment: "production" } },
    "infisical.environment",
  ],
  ["two surfaces on one host", { hostLabels: { ...hostLabels, guest: "staging" } }, "hostLabels"],
  [
    "both buckets under one name",
    { r2: { ...r2, buckets: { settings: r2.buckets.settings, tenantObjects: r2.buckets.settings } } },
    "r2.buckets",
  ],
  ["one Worker for both Cloudflare apps", { workers: { ...workers, workspace: workers.site } }, "workers"],
  [
    "a prod keep-awake Worker name",
    { workers: { ...workers, keepAwake: { ...workers.keepAwake, name: "lectern-keep-awake-prod" } } },
    "workers.keepAwake.name",
  ],
  [
    "the keep-awake Worker under the site Worker's name",
    { workers: { ...workers, keepAwake: { ...workers.keepAwake, name: workers.site.name } } },
    "workers",
  ],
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

test("declares the built Astro Worker as the site entry, not the source it is built from", () => {
  const { site } = stagingDeclaration.workers;
  expect(site.main).toMatch(/^dist\/.+\.mjs$/u);
  expect(site.assets).toMatch(/^dist\//u);
});

test("accepts the committed staging declaration", () => {
  expect(parseStagingDeclaration(structuredClone(stagingDeclaration))).toEqual(stagingDeclaration);
  expect(stagingDeclaration.environment).toBe("staging");
  expect(stagingDeclaration.render.region).toBe("virginia");
});

test("keeps every production identifier out of the derived inventory", () => {
  expect(JSON.stringify(parseStagingInventory(inputs))).not.toMatch(/\bprod(?:uction)?\b/iu);
});

function keyPaths(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    `${prefix}${key}`,
    ...keyPaths(child, `${prefix}${key}.`),
  ]);
}

test("leaves provider endpoints and call budgets to providers.json", () => {
  expect(keyPaths(stagingDeclaration).filter((path) => /apiBaseUrl|deadline|maxAttempts/iu.test(path))).toEqual(
    [],
  );
  expect(Object.keys(defaultProviders)).toEqual(expect.arrayContaining(["render", "infisical"]));
});

test("names each hosted origin with the key of its local origin", () => {
  const surfaces = Object.keys(localOrigins).filter((key) => key !== "workspaceUrl");
  expect(Object.keys(parseStagingInventory(inputs).origins)).toEqual(surfaces);
  expect(Object.keys(stagingDeclaration.hostLabels)).toEqual(surfaces);
});
