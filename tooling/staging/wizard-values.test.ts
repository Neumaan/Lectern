import { stagingDeclaration } from "@acme/config";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { runRelease } from "../release/cli.ts";
import { captureOutput, inventoryInputs } from "./staging-fixture.ts";
import { releaseVariables, runWizardValues } from "./wizard-values.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const workflow = read("../../.github/workflows/release.yml");
const wizard = read("provision-wizard.sh");
const named = (kind: "vars" | "secrets") =>
  new Set([...workflow.matchAll(new RegExp(`\\b${kind}\\.([A-Z0-9_]+)`, "gu"))].map(([, name]) => name));
const saved = { ...inventoryInputs, INFISICAL_PROJECT_ID: "project-1", RENDER_SERVICE_ID: "srv-abc123" };

test("derives a value for exactly the variables that the release workflow reads", () => {
  const variables = releaseVariables(saved);
  expect(new Set(Object.keys(variables))).toEqual(named("vars"));
  expect(variables).toMatchObject({
    STAGING_BASE_DOMAIN: "owner-domain.example",
    RELEASE_API_ORIGIN: "https://api-staging.owner-domain.example",
    RELEASE_SITE_ORIGIN: "https://staging.owner-domain.example",
    RELEASE_GUEST_ORIGIN: "https://share-staging.owner-domain.example",
    RELEASE_WORKSPACE_ORIGIN: "https://app-staging.owner-domain.example",
    RENDER_SERVICE_ID: "srv-abc123",
  });
  expect(read("../../.github/workflows/complexity.yml")).toContain(
    `    name: ${variables["RELEASE_REQUIRED_CHECKS"]}\n`,
  );
});

test("the release gate accepts the derived variables and asks only for what GitHub supplies", async () => {
  const { err } = captureOutput();
  expect(await runRelease("gate", releaseVariables(saved))).toBe(2);
  expect(err.join("")).not.toMatch(/RELEASE_(?!CANDIDATE|BRANCH|PREDECESSOR_FILE)|STAGING_/u);
});

test("the provisioning wizard asks for every secret that the release workflow reads", () => {
  const listed = /^GITHUB_SECRETS=\((.+)\)$/mu.exec(wizard)?.[1]?.split(" ") ?? [];
  expect(new Set(listed)).toEqual(named("secrets"));
});

test("the provisioning wizard collects every secret that the staging declaration names", () => {
  for (const name of new Set(Object.values(stagingDeclaration.secrets).flat()))
    expect(wizard, name).toContain(`infisical_add ${name} `);
});

test.each([
  ["STAGING_BASE_DOMAIN", "https://owner-domain.example"],
  ["CLOUDFLARE_ACCOUNT_ID", "account"],
  ["NEON_STAGING_HOST", "ep-quiet-field-a1b2c3-pooler.us-east-1.aws.neon.tech"],
  ["CLERK_STAGING_PUBLISHABLE_KEY", `pk_test_${btoa("other-owl-1.clerk.accounts.dev$")}`],
  ["STAGING_OPERATIONS_TENANT_ID", "7c9e6679-7425-40de-944b-e07fc1f90ae7"],
  ["STAGING_API_TRUST_PROXY", "0.0.0.0/0"],
  ["RENDER_SERVICE_ID", "https://dashboard.render.com/web/srv-abc123"],
  ["INFISICAL_PROJECT_ID", ""],
])("check accepts a good %s and refuses a bad one without printing it", (name, bad) => {
  const { out, err } = captureOutput();
  const good = { STAGING_API_TRUST_PROXY: "false", ...saved };
  expect(runWizardValues(["check", name], good)).toBe(0);
  expect(runWizardValues(["check", name], { ...good, [name]: bad })).toBe(1);
  expect([...out, ...err]).toEqual([]);
});

test("check judges one value while later answers are still missing", () => {
  expect(runWizardValues(["check", "STAGING_BASE_DOMAIN"], { STAGING_BASE_DOMAIN: "owner.example" })).toBe(0);
  expect(runWizardValues(["check", "CLOUDFLARE_ACCOUNT_ID"], { STAGING_BASE_DOMAIN: "owner.example" })).toBe(1);
});

test("prints one NAME=value line per variable and refuses an unknown command", () => {
  const { out, err } = captureOutput();
  expect(runWizardValues(["variables"], saved)).toBe(0);
  expect(out.join("").trimEnd().split("\n")).toEqual(
    Object.entries(releaseVariables(saved)).map(([name, value]) => `${name}=${value}`),
  );
  expect(runWizardValues(["check"], saved)).toBe(2);
  expect(err.join("")).toBe("Usage: node tooling/staging/wizard-values.ts variables | check <NAME>\n");
});

test("refuses to derive variables from an incomplete inventory", () => {
  expect(() => releaseVariables({ ...saved, RENDER_SERVICE_ID: undefined })).toThrow("RENDER_SERVICE_ID");
  expect(() => releaseVariables({ ...saved, NEON_STAGING_HOST: undefined })).toThrow("NEON_STAGING_HOST");
});
