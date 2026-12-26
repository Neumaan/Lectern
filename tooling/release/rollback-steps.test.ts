import { expect, test } from "vitest";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { createSteps, rollbackPolicySchema } from "./rollback-steps.ts";

const older = "a".repeat(40);
const newer = "c".repeat(40);
const versions = { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 2 };
const policy = rollbackPolicySchema.parse({
  activationTimeoutMs: 20,
  activationAttempts: 2,
  smokeTimeoutMs: 20,
  versionsTimeoutMs: 20,
});

// Every target serves the regressed `newer` release and still retains `older`.
const both = [older, newer];
const providers = () =>
  createFakeReleaseProviders({
    retained: { site: both, workspace: both, api: both },
    active: { site: newer, workspace: newer, api: newer },
    versions,
    regressedRevisions: [newer],
  });

test("activates the Workers on Cloudflare and the API on Render, then runs smoke and reads versions", async () => {
  const fake = providers();
  const steps = createSteps(fake.adapters, policy);
  expect(await steps.deploy(older)).toEqual({
    activations: [
      { target: "site", provider: "cloudflare", release: older, attempts: 1, outcome: "activated" },
      { target: "workspace", provider: "cloudflare", release: older, attempts: 1, outcome: "activated" },
      { target: "api", provider: "render", release: older, attempts: 1, outcome: "activated" },
    ],
    smoke: { result: "passed" },
    identities: { api: older, site: older, share: older, workspace: older },
    versions,
  });
  expect(steps.stepFailures).toEqual([]);
});

test("retries an activation within the policy's attempts, since serving a retained release is idempotent", async () => {
  const fake = providers();
  fake.fail("api", "error");
  const { activations } = await createSteps(fake.adapters, policy).deploy(older);
  expect(activations[2]).toEqual({
    target: "api",
    provider: "render",
    release: older,
    attempts: 2,
    outcome: "activated",
  });
  expect(fake.calls.filter((call) => call.startsWith("render"))).toEqual([
    `render activate api ${older}`,
    `render activate api ${older}`,
  ]);
});

test("gives up on a hung activation after the policy's attempts and skips smoke", async () => {
  const fake = providers();
  fake.fail("workspace", "hang", "error");
  const deployed = await createSteps(fake.adapters, policy).deploy(older);
  expect(deployed.activations[1]).toEqual({
    target: "workspace",
    provider: "cloudflare",
    release: older,
    attempts: 2,
    outcome: "failed",
    failure: "error",
  });
  expect(deployed).toMatchObject({ smoke: undefined, versions: undefined });
  expect(deployed.identities).toEqual({ api: null, site: null, share: null, workspace: null });
  expect(fake.calls).not.toContain("smoke");
});

test("records a timed-out, failed or malformed probe as a typed failure without the provider's message", async () => {
  const fake = providers();
  fake.fail("smoke", "hang");
  fake.fail("versions", "malformed", "error");
  const steps = createSteps(fake.adapters, policy);
  expect(await steps.deploy(older)).toMatchObject({ smoke: undefined, versions: undefined });
  expect(await steps.versions()).toBeUndefined();
  expect(steps.stepFailures).toEqual([
    { step: "smoke", failure: "timeout" },
    { step: "versions", failure: "invalid_response" },
    { step: "versions", failure: "error" },
  ]);
  expect(JSON.stringify(steps.stepFailures)).not.toContain("secret-value");
});

test.each([
  ["no attempts", { activationAttempts: 0 }],
  ["a fractional timeout", { smokeTimeoutMs: 1.5 }],
  ["an unknown setting", { retryForever: true }],
])("rejects a rollback policy with %s", (_case, change) => {
  expect(rollbackPolicySchema.safeParse({ ...policy, ...change }).success).toBe(false);
});
