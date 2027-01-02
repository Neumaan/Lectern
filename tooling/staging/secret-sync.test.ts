import { defaultLimits, limitsFor, parseStagingInventory, stagingDeclaration } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createFakeSecretProviders, type FakeSecret } from "../../tests/fakes/secret-providers.ts";
import { renderVariables } from "./definitions.ts";
import { createInfisicalSource, createRenderEnv } from "./secret-providers.ts";
import { readOperatorEnv, readSyncProviders, syncStagingSecrets, syncSucceeded } from "./secret-sync.ts";

const issuerHost = "quiet-owl-12.clerk.accounts.dev";
const inputs = {
  STAGING_BASE_DOMAIN: "owner-domain.example",
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  NEON_STAGING_HOST: "ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech",
  NEON_STAGING_DATABASE: "lectern_staging",
  CLERK_STAGING_ISSUER: `https://${issuerHost}`,
  CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa(`${issuerHost}$`)}`,
  STAGING_OPERATIONS_TENANT_ID: "0199f0c0-0000-7000-8000-000000000005",
};
const inventory = parseStagingInventory(inputs);
const nowMs = Date.UTC(2026, 11, 26, 0, 0, 0);
const fresh = new Date(nowMs - 89 * 86_400_000).toISOString();
const expired = new Date(nowMs - 91 * 86_400_000).toISOString();
const declared = [...new Set(Object.values(stagingDeclaration.secrets).flat())];
const secretValue = (name: string) => `synthetic-value-of-${name}`;
const { synced } = renderVariables(stagingDeclaration);

let fake: ReturnType<typeof createFakeSecretProviders> | undefined;
afterEach(() => fake?.close());

const budget = { deadlineMs: 1_000, maxAttempts: 1, http: limitsFor("http", defaultLimits) };

type RunOptions = {
  apply: boolean;
  omit?: string[];
  old?: string[];
  undated?: string[];
  imported?: string[];
  renderKey?: string;
  target?: typeof inventory;
};

function updatedAt(options: RunOptions, name: string) {
  if (options.old?.includes(name)) return expired;
  return options.undated?.includes(name) ? "not-a-date" : fresh;
}

async function run(options: RunOptions) {
  const secrets: Record<string, FakeSecret> = {};
  const imported: Record<string, string> = {};
  for (const name of declared.filter((secret) => !options.omit?.includes(secret))) {
    if (options.imported?.includes(name)) imported[name] = secretValue(name);
    else secrets[name] = { value: secretValue(name), updatedAt: updatedAt(options, name) };
  }
  const renderEnv = { APP_ENVIRONMENT: "staging", LEGACY_FLAG: "1" };
  fake = createFakeSecretProviders({
    identity: { clientId: "identity", clientSecret: "identity-secret" },
    project: { id: "project-1", environment: "staging", secretPath: "/" },
    secrets,
    imports: [{ environment: "shared", secretPath: "/", secrets: imported }],
    render: { apiKey: "render-key", serviceId: "srv-staging", env: renderEnv, pageSize: 100 },
  });
  const origin = await fake.start();
  const report = await syncStagingSecrets({
    declaration: stagingDeclaration,
    inventory: options.target ?? inventory,
    source: createInfisicalSource({
      baseUrl: `${origin}/infisical`,
      clientId: "identity",
      clientSecret: "identity-secret",
      projectId: "project-1",
      environment: "staging",
      secretPath: "/",
      ...budget,
    }),
    render: createRenderEnv({
      baseUrl: `${origin}/render`,
      apiKey: options.renderKey ?? "render-key",
      serviceId: "srv-staging",
      ...budget,
      pageSize: 100,
    }),
    apply: options.apply,
    now: () => nowMs,
  });
  return { report, fake };
}

const writes = (server: { requests: { method: string }[] }) =>
  server.requests.filter(({ method }) => method === "PUT");

test("a dry run reports names only and writes nothing", async () => {
  const { report, fake: server } = await run({ apply: false, omit: ["TENANT_OBJECTS_R2_SECRET_ACCESS_KEY"] });
  expect(report).toEqual({
    mode: "dry-run",
    missing: { objects: ["TENANT_OBJECTS_R2_SECRET_ACCESS_KEY"] },
    rotation: {
      basis:
        "Age is Infisical's updatedAt, which changes on any edit to a secret, not only a new value. A recent date does not prove a rotation. Secrets in unknownAge are imported and have no update time; check them where they are defined.",
      windowDays: 90,
      stale: [],
      unknownAge: [],
    },
    render: { sync: synced, unexpected: ["LEGACY_FLAG"], written: [] },
  });
  expect(syncSucceeded(report)).toBe(false);
  expect(writes(server)).toEqual([]);
  expect(JSON.stringify(report)).not.toMatch(/synthetic-value|owner-domain|neon\.tech/u);
});

test("apply writes nothing while the operations tenant input is missing", async () => {
  const target = parseStagingInventory({ ...inputs, STAGING_OPERATIONS_TENANT_ID: undefined });
  const { report, fake: server } = await run({ apply: true, target });
  expect(report.missing).toEqual({ api: ["OPERATIONS_TENANT_ID"] });
  expect(report.render.written).toEqual([]);
  expect(syncSucceeded(report)).toBe(false);
  expect(writes(server)).toEqual([]);
});

test("apply sets every synced Render variable from the inventory and Infisical", async () => {
  const { report, fake: server } = await run({ apply: true });
  expect(report.render.written).toEqual(synced);
  expect(syncSucceeded(report)).toBe(true);
  expect(server.renderEnv.get("WORKSPACE_ORIGIN")).toBe("https://app-staging.owner-domain.example");
  expect(server.renderEnv.get("APP_DATABASE_TARGET")).toBe(
    "ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech/lectern_staging",
  );
  expect(server.renderEnv.get("SENTRY_DSN")).toBe(secretValue("SENTRY_DSN"));
  expect(server.renderEnv.get("CLERK_WEBHOOK_SIGNING_SECRET")).toBe(secretValue("CLERK_WEBHOOK_SIGNING_SECRET"));
  for (const name of [
    "DODO_API_KEY",
    "DODO_WEBHOOK_SIGNING_SECRET",
    "BREVO_API_KEY",
    "BREVO_SENDER_NAME",
    "BREVO_SENDER_EMAIL",
  ]) {
    expect(server.renderEnv.get(name)).toBe(secretValue(name));
  }
  expect(server.renderEnv.has("MIGRATION_DATABASE_URL")).toBe(false);
  expect(server.renderEnv.has("TENANT_OBJECTS_R2_SECRET_ACCESS_KEY")).toBe(false);
  expect(JSON.stringify(report)).not.toContain("synthetic-value");
});

test("apply writes nothing while an API secret is missing from Infisical", async () => {
  const { report, fake: server } = await run({ apply: true, omit: ["CLERK_SECRET_KEY"] });
  expect(report.missing).toEqual({ api: ["CLERK_SECRET_KEY"] });
  expect(report.render.written).toEqual([]);
  expect(writes(server)).toEqual([]);
});

test("reports secrets older than the rotation window by name", async () => {
  const { report } = await run({ apply: false, old: ["SENTRY_DSN", "MIGRATION_DATABASE_URL"] });
  expect(report.rotation.stale).toEqual(["MIGRATION_DATABASE_URL", "SENTRY_DSN"]);
  expect(syncSucceeded(report)).toBe(false);
});

test("syncs an imported secret and reports that Infisical gives no update time for it", async () => {
  const { report, fake: server } = await run({
    apply: true,
    imported: ["CLERK_JWT_KEY", "MIGRATION_DATABASE_URL"],
  });
  expect(report.missing).toEqual({});
  expect(report.rotation).toMatchObject({ stale: [], unknownAge: ["CLERK_JWT_KEY", "MIGRATION_DATABASE_URL"] });
  expect(server.renderEnv.get("CLERK_JWT_KEY")).toBe(secretValue("CLERK_JWT_KEY"));
  expect(syncSucceeded(report)).toBe(true);
});

test("names the failed provider step and stops before writing", async () => {
  const { report, fake: server } = await run({ apply: true, renderKey: "revoked-key" });
  expect(report.failedStep).toBe("render-list");
  expect(writes(server)).toEqual([]);
});

test("names missing operator credentials without echoing values", () => {
  expect(() => readOperatorEnv({ INFISICAL_CLIENT_ID: "client", RENDER_SERVICE_ID: "private-service" })).toThrow(
    "Invalid sync configuration. Fields: INFISICAL_CLIENT_SECRET, INFISICAL_PROJECT_ID, RENDER_API_KEY, RENDER_SERVICE_ID",
  );
});

test("reads the Infisical and Render settings within the process HTTP budget, over HTTPS", () => {
  const http = limitsFor("http", defaultLimits);
  expect(readSyncProviders({})).toEqual({
    infisical: { apiBaseUrl: "https://app.infisical.com/api", deadlineMs: 5_000, maxAttempts: 3, http },
    render: { apiBaseUrl: "https://api.render.com/v1", deadlineMs: 5_000, maxAttempts: 3, http },
  });
  expect(() => readSyncProviders({ INFISICAL_DEADLINE_MS: "9000" })).toThrow(
    "Invalid INFISICAL_DEADLINE_MS. It must not exceed HTTP_DEADLINE_MS, the process HTTP budget.",
  );
  expect(() =>
    readSyncProviders({ RENDER_MAX_ATTEMPTS: "3", INFISICAL_MAX_ATTEMPTS: "1", HTTP_MAX_ATTEMPTS: "2" }),
  ).toThrow("Invalid RENDER_MAX_ATTEMPTS. It must not exceed HTTP_MAX_ATTEMPTS, the process HTTP budget.");
  // Clerk and R2 belong to the API, so their budgets do not stop the sync.
  expect(readSyncProviders({ CLERK_DEADLINE_MS: "9000", R2_DEADLINE_MS: "9000" }).render.deadlineMs).toBe(5_000);
  expect(() => readSyncProviders({ RENDER_API_BASE_URL: "http://api.render.test/v1" })).toThrow(
    "Invalid RENDER_API_BASE_URL. Supply an HTTPS URL without credentials, query or fragment.",
  );
});

test("reports a secret whose update time cannot be read as stale", async () => {
  const { report } = await run({ apply: false, undated: ["CLERK_SECRET_KEY"] });
  expect(report.rotation).toMatchObject({ stale: ["CLERK_SECRET_KEY"], unknownAge: [] });
  expect(syncSucceeded(report)).toBe(false);
});

// An Infisical source that lists every declared secret but returns no value for any of them.
const valuelessSource = {
  list: () => Promise.resolve(declared.map((name) => ({ name, updatedAt: fresh }))),
  values: () => Promise.resolve(new Map<string, string>()),
};

test("stops apply at the Infisical read when a listed secret has no value, before writing it", async () => {
  const written: string[] = [];
  const report = await syncStagingSecrets({
    declaration: stagingDeclaration,
    inventory,
    source: valuelessSource,
    render: { names: () => Promise.resolve([]), write: (name) => Promise.resolve(void written.push(name)) },
    apply: true,
    now: () => nowMs,
  });
  const fromInventory = synced.filter((name) => name in inventory.targets.api.env);
  expect(report.failedStep).toBe("infisical-read");
  expect(report.render.written).toEqual(fromInventory);
  expect(written).toEqual(fromInventory);
  expect(syncSucceeded(report)).toBe(false);
});

test("rethrows an error that no provider step raised", async () => {
  const bug = new TypeError("render client bug");
  const sync = syncStagingSecrets({
    declaration: stagingDeclaration,
    inventory,
    source: valuelessSource,
    render: { names: () => Promise.reject(bug), write: () => Promise.resolve() },
    apply: false,
    now: () => nowMs,
  });
  await expect(sync).rejects.toBe(bug);
});

test("returns the operator credentials when every field is valid", () => {
  const env = {
    INFISICAL_CLIENT_ID: "client",
    INFISICAL_CLIENT_SECRET: "client-secret",
    INFISICAL_PROJECT_ID: "project-1",
    RENDER_API_KEY: "render-key",
    RENDER_SERVICE_ID: "srv-staging1",
  };
  expect(readOperatorEnv({ ...env, UNRELATED: "ignored" })).toEqual(env);
});
