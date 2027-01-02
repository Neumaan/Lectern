import { defaultProductSettings, parseStagingInventory } from "@acme/config";
import { onTestFinished, vi } from "vitest";

/** Synthetic owner inputs and secrets for the staging targets. No value names a real account. */
export const issuerHost = "quiet-owl-12.clerk.accounts.dev";
export const inventoryInputs = {
  STAGING_BASE_DOMAIN: "owner-domain.example",
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  NEON_STAGING_HOST: "ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech",
  NEON_STAGING_DATABASE: "lectern_staging",
  CLERK_STAGING_ISSUER: `https://${issuerHost}`,
  CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa(`${issuerHost}$`)}`,
  STAGING_OPERATIONS_TENANT_ID: "0199f0c0-0000-7000-8000-000000000005",
};
export const inventory = parseStagingInventory(inventoryInputs);

const synthetic: Record<string, string> = {
  APP_DATABASE_URL:
    "postgresql://slides_app:synthetic@ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech/lectern_staging?sslmode=require",
  MIGRATION_DATABASE_URL:
    "postgresql://slides_migrator:synthetic@ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech/lectern_staging?sslmode=require",
  CLERK_SECRET_KEY: "sk_test_synthetic",
  CLERK_JWT_KEY: "-----BEGIN PUBLIC KEY-----\nsynthetic\n-----END PUBLIC KEY-----",
  CLERK_WEBHOOK_SIGNING_SECRET: `whsec_${btoa("Synthetic staging test key")}`,
  SENTRY_DSN: "https://aabbccddeeff00112233445566778899@o1.ingest.sentry.io/2",
  PRODUCT_SETTINGS_JSON: JSON.stringify(defaultProductSettings),
  PUBLIC_SETTINGS_R2_ACCESS_KEY_ID: "settings-key",
  PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY: "settings-secret",
  UPSTASH_API_BASE_URL: "https://quiet-owl-12.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "upstash-rest-token-synthetic",
  WORKSPACE_PROXY_SECRET: "synthetic-workspace-proxy-secret-0001",
  DODO_API_KEY: "test_dodo_synthetic",
  DODO_WEBHOOK_SIGNING_SECRET: `whsec_${btoa("Synthetic staging dodo key")}`,
  BREVO_API_KEY: "brevo-synthetic-key",
  BREVO_SENDER_NAME: "Lectern",
  BREVO_SENDER_EMAIL: "billing@owner-domain.example",
  TENANT_OBJECTS_R2_ACCESS_KEY_ID: "objects-key",
  TENANT_OBJECTS_R2_SECRET_ACCESS_KEY: "objects-secret",
};

// The commit a release deploys. Render reports it as RENDER_GIT_COMMIT; the Worker deploy job receives it.
export const build = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
export const workerDeploy = { RELEASE_IDENTITY: build };

/** A target's derived variables, with a synthetic value for each of its secrets. */
export function targetEnv(name: keyof typeof inventory.targets) {
  const target = inventory.targets[name];
  return { ...target.env, ...Object.fromEntries(target.secrets.map((secret) => [secret, synthetic[secret]])) };
}

/** Reads a generated `wrangler.jsonc`: comment lines and trailing commas, as the generator writes them. */
export const parseJsonc = (text: string): unknown =>
  JSON.parse(text.replace(/^\/\/.*\n/gmu, "").replace(/,(\s*[}\]])/gu, "$1"));

/** Collects what a command writes to stdout and stderr during one test, and restores both streams after it. */
export function captureOutput() {
  const out: string[] = [];
  const err: string[] = [];
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation((text) => out.push(String(text)) > 0);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((text) => err.push(String(text)) > 0);
  onTestFinished(() => {
    stdout.mockRestore();
    stderr.mockRestore();
  });
  return { out, err };
}
