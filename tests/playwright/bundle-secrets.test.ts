import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { browserForbiddenNames, scanBundles, serverOnlyNames } from "./bundle-secrets.ts";

function bundleFixture(files: Readonly<Record<string, string>>) {
  const base = mkdtempSync(join(tmpdir(), "lectern-bundle-"));
  onTestFinished(() => rmSync(base, { recursive: true, force: true }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(base, path, ".."), { recursive: true });
    writeFileSync(join(base, path), text);
  }
  return base;
}

// Assembled at run time so the repository's secret scan never sees a whole credential.
const secretKey = ["sk", "live", "Ab12Cd34Ef56Gh78Ij90"].join("_");
const brevoKey = ["xkeysib", "Ab12Cd", "34Ef56", "Gh78Ij90"].join("-");
const signingSecret = ["whsec", "MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"].join("_");
const jwt = ["eyJhbGciOiJSUzI1NiJ9", "eyJzdWIiOiJ1c2VyXzEifQ", "c2lnbmF0dXJlLXZhbHVl"].join(".");

test.each(["providerCostMicrosPerCredit:1e4", '"estimateMarginPercent": 25'])("rejects bundled %s", (value) => {
  const base = bundleFixture({ "app.js": value });
  expect(scanBundles([base], base).findings).toEqual([{ file: "app.js", rule: "value:billing-economics" }]);
});

test("names the server secrets that neither browser target receives, so not PRODUCT_SETTINGS_JSON", () => {
  expect(serverOnlyNames()).toEqual([
    "APP_DATABASE_URL",
    "BREVO_API_KEY",
    "BREVO_SENDER_EMAIL",
    "BREVO_SENDER_NAME",
    "CLERK_JWT_KEY",
    "CLERK_SECRET_KEY",
    "CLERK_WEBHOOK_SIGNING_SECRET",
    "CLOUDFLARE_API_TOKEN",
    "DODO_API_KEY",
    "DODO_WEBHOOK_SIGNING_SECRET",
    "INFISICAL_CLIENT_SECRET",
    "MIGRATION_DATABASE_URL",
    "PUBLIC_SETTINGS_R2_ACCESS_KEY_ID",
    "PUBLIC_SETTINGS_R2_SECRET_ACCESS_KEY",
    "RENDER_API_KEY",
    "SENTRY_DSN",
    "TENANT_OBJECTS_R2_ACCESS_KEY_ID",
    "TENANT_OBJECTS_R2_SECRET_ACCESS_KEY",
    "UPSTASH_API_BASE_URL",
    "UPSTASH_REDIS_REST_TOKEN",
  ]);
});

test("forbids the workspace Worker's own secrets in the files it serves to browsers", () => {
  expect(serverOnlyNames()).not.toContain("WORKSPACE_PROXY_SECRET");
  expect(browserForbiddenNames()).toContain("WORKSPACE_PROXY_SECRET");
  const base = bundleFixture({ "dist/assets/app.js": "const secret = env.WORKSPACE_PROXY_SECRET;" });
  expect(scanBundles([join(base, "dist")], base, browserForbiddenNames()).findings).toEqual([
    { file: "dist/assets/app.js", rule: "name:WORKSPACE_PROXY_SECRET" },
  ]);
});

test("reports server-only names and secret-shaped values by file and rule, never by value", () => {
  const base = bundleFixture({
    "dist/assets/app.js": `const key = env.CLERK_SECRET_KEY ?? "${secretKey}";`,
    "dist/index.html": `<script>window.token = "${jwt}"</script>`,
    "dist/worker/entry.mjs": [
      `const pem = "-----BEGIN PUBLIC KEY-----", hook = "${signingSecret}";`,
      `const db = "postgres://slides_app:hunter2@db.example.test/app";`,
      `const dsn = "https://${"a".repeat(32)}@o1.ingest.sentry.io/2", upstash = env.UPSTASH_REDIS_REST_TOKEN;`,
      `const billing = [env.DODO_API_KEY, env.DODO_WEBHOOK_SIGNING_SECRET, env.BREVO_API_KEY, "${brevoKey}"];`,
    ].join("\n"),
    // The Clerk publishable key, public origins and longer names pass, and fonts, images and maps are skipped.
    "dist/assets/public.js": `"pk_test_${btoa("clerk.lectern.test$")}", "https://api.example.test", MY_SENTRY_DSN_X`,
    "dist/assets/app.js.map": `{"sourcesContent":["env.CLERK_SECRET_KEY"]}`,
    "dist/favicon.png": secretKey,
  });
  const { scanned, findings } = scanBundles([join(base, "dist")], base);
  expect(scanned).toEqual([
    "dist/assets/app.js",
    "dist/assets/public.js",
    "dist/index.html",
    "dist/worker/entry.mjs",
  ]);
  expect(findings).toEqual([
    { file: "dist/assets/app.js", rule: "name:CLERK_SECRET_KEY" },
    { file: "dist/assets/app.js", rule: "value:clerk-secret-key" },
    { file: "dist/index.html", rule: "value:jwt" },
    { file: "dist/worker/entry.mjs", rule: "name:BREVO_API_KEY" },
    { file: "dist/worker/entry.mjs", rule: "name:DODO_API_KEY" },
    { file: "dist/worker/entry.mjs", rule: "name:DODO_WEBHOOK_SIGNING_SECRET" },
    { file: "dist/worker/entry.mjs", rule: "name:UPSTASH_REDIS_REST_TOKEN" },
    { file: "dist/worker/entry.mjs", rule: "value:brevo-api-key" },
    { file: "dist/worker/entry.mjs", rule: "value:webhook-signing-secret" },
    { file: "dist/worker/entry.mjs", rule: "value:pem-key" },
    { file: "dist/worker/entry.mjs", rule: "value:database-url" },
    { file: "dist/worker/entry.mjs", rule: "value:sentry-dsn" },
  ]);
  expect(JSON.stringify(findings)).not.toContain("hunter2");
});
