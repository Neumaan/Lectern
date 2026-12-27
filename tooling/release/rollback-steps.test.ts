import { expect, test } from "vitest";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { createSteps, rollbackPolicySchema, type RollbackLog } from "./rollback-steps.ts";

const older = "a".repeat(40);
const newer = "c".repeat(40);
const versions = { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 2 };
const policy = rollbackPolicySchema.parse({
  activationTimeoutMs: 20,
  activationAttempts: 2,
  smokeTimeoutMs: 20,
  versionsTimeoutMs: 20,
});

const quiet: RollbackLog = { warn: () => undefined };
function recordingLog() {
  const entries: { fields: unknown; message: string }[] = [];
  const log: RollbackLog = {
    warn(fields, message) {
      entries.push({ fields, message });
    },
  };
  return { log, entries };
}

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
  const steps = createSteps(fake.adapters, policy, quiet);
  expect(await steps.deploy(older)).toEqual({
    activations: [
      { target: "site", provider: "cloudflare", release: older, attempts: 1, outcome: "activated" },
      { target: "workspace", provider: "cloudflare", release: older, attempts: 1, outcome: "activated" },
      { target: "api", provider: "render", release: older, attempts: 1, outcome: "activated" },
    ],
    smoke: { result: "passed" },
    identities: { api: older, site: older, guest: older, workspace: older },
    versions,
  });
  expect(fake.calls).toContain(`smoke ${older}`);
  expect(steps.stepFailures).toEqual([]);
});

test("summarizes the smoke report's findings by cause and category", async () => {
  const redeployed = await createSteps(providers().adapters, policy, quiet).deploy(newer);
  expect(redeployed.smoke).toEqual({ result: "failed", cause: "release", categories: ["isolation"] });
});

test("keeps a reported identity that is not a revision out of the observation", async () => {
  const fake = providers();
  const host = "https://site-staging.example.test";
  const smoke = ({ release }: { release: string }) =>
    Promise.resolve({
      candidate: release,
      qualified: false,
      identities: { api: release, site: host, guest: host, workspace: release },
      findings: [{ category: "identity", surface: "site", expected: release, observed: host }],
    });
  const deployed = await createSteps({ ...fake.adapters, smoke }, policy, quiet).deploy(older);
  expect(deployed.identities).toEqual({
    api: older,
    site: "unrecognized",
    guest: "unrecognized",
    workspace: older,
  });
  expect(deployed.smoke).toEqual({ result: "failed", cause: "ambiguous", categories: ["identity"] });
});

test("refuses a smoke report that checked another release than the one just activated", async () => {
  const fake = providers();
  const smoke = ({ signal }: { release: string; signal: AbortSignal }) =>
    fake.adapters.smoke({ release: newer, signal });
  const steps = createSteps({ ...fake.adapters, smoke }, policy, quiet);
  const deployed = await steps.deploy(older);
  expect(deployed).toMatchObject({
    smoke: undefined,
    identities: { api: null, site: null, guest: null, workspace: null },
  });
  expect(steps.stepFailures).toEqual([{ step: "smoke", failure: "unmatched-smoke" }]);
});

test("retries an activation within the policy's attempts, since serving a retained release is idempotent", async () => {
  const fake = providers();
  fake.fail("api", "error");
  const { activations } = await createSteps(fake.adapters, policy, quiet).deploy(older);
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

test("gives up on a hung activation after the policy's attempts, activates nothing after it and skips smoke", async () => {
  const fake = providers();
  fake.fail("workspace", "hang", "error");
  const deployed = await createSteps(fake.adapters, policy, quiet).deploy(older);
  expect(deployed.activations).toEqual([
    { target: "site", provider: "cloudflare", release: older, attempts: 1, outcome: "activated" },
    {
      target: "workspace",
      provider: "cloudflare",
      release: older,
      attempts: 2,
      outcome: "failed",
      failure: "error",
    },
    { target: "api", provider: "render", release: older, attempts: 0, outcome: "skipped" },
  ]);
  expect(fake.calls.filter((call) => call.includes("activate api"))).toEqual([]);
  expect(fake.served()).toEqual({ api: newer, site: older, guest: older, workspace: newer });
  expect(deployed).toMatchObject({ smoke: undefined, versions: undefined });
  expect(deployed.identities).toEqual({ api: null, site: null, guest: null, workspace: null });
  expect(fake.calls.filter((call) => call.startsWith("smoke"))).toEqual([]);
});

test("records a timed-out, failed or malformed probe as a typed failure without the provider's message", async () => {
  const fake = providers();
  fake.fail("smoke", "hang");
  fake.fail("versions", "malformed", "error");
  const steps = createSteps(fake.adapters, policy, quiet);
  expect(await steps.deploy(older)).toMatchObject({ smoke: undefined, versions: undefined });
  expect(await steps.versions()).toBeUndefined();
  fake.fail("smoke", "malformed");
  expect(await steps.deploy(older)).toMatchObject({ smoke: undefined });
  expect(steps.stepFailures).toEqual([
    { step: "smoke", failure: "timeout" },
    { step: "versions", failure: "invalid-response" },
    { step: "versions", failure: "error" },
    { step: "smoke", failure: "invalid-response" },
  ]);
  expect(JSON.stringify(steps.stepFailures)).not.toContain("secret-value");
});

test("logs every caught failure by its kind through the injected logger, without the provider's message", async () => {
  const fake = providers();
  const { log, entries } = recordingLog();
  fake.fail("api", "error");
  fake.fail("smoke", "malformed");
  fake.fail("versions", "hang");
  await createSteps(fake.adapters, policy, log).deploy(older);
  expect(entries).toEqual([
    {
      fields: { step: "activation", target: "api", attempt: 1, failure: "error" },
      message: "Rollback step failed",
    },
    { fields: { step: "smoke", failure: "invalid-response" }, message: "Rollback step failed" },
    { fields: { step: "versions", failure: "timeout" }, message: "Rollback step failed" },
  ]);
  expect(JSON.stringify(entries)).not.toContain("secret-value");
});

test.each([
  ["no attempts", { activationAttempts: 0 }],
  ["a fractional timeout", { smokeTimeoutMs: 1.5 }],
  ["an unknown setting", { retryForever: true }],
])("rejects a rollback policy with %s", (_case, change) => {
  expect(rollbackPolicySchema.safeParse({ ...policy, ...change }).success).toBe(false);
});
