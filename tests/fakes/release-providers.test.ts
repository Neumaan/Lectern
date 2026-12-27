import { expect, test } from "vitest";
import { parseSmokeReport } from "../../tooling/release/smoke.ts";
import { createFakeReleaseProviders } from "./release-providers.ts";

const older = "a".repeat(40);
const newer = "c".repeat(40);
const signal = new AbortController().signal;

function providers() {
  return createFakeReleaseProviders({
    retained: { site: [older, newer], workspace: [older, newer], api: [older, newer] },
    active: { site: newer, workspace: newer, api: newer },
    versions: { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 2 },
    regressedRevisions: [newer],
  });
}

const categories = async (fake: ReturnType<typeof providers>, release: string) =>
  parseSmokeReport(await fake.adapters.smoke({ release, signal })).findings.map(({ category }) => category);

test("serves a retained release on the site Worker for both the site and guest hostnames", async () => {
  const fake = providers();
  await fake.adapters.cloudflare.activate({ target: "site", release: older, signal });
  expect(fake.served()).toEqual({ api: newer, site: older, guest: older, workspace: newer });
  expect(fake.calls).toEqual([`cloudflare activate site ${older}`]);
});

test("refuses a release the provider does not retain or a target it does not host", async () => {
  const fake = providers();
  await expect(fake.adapters.render.activate({ target: "api", release: "b".repeat(40), signal })).rejects.toThrow(
    "deployment not found",
  );
  await expect(fake.adapters.render.activate({ target: "site", release: older, signal })).rejects.toThrow(
    "deployment not found",
  );
  expect(fake.served().api).toBe(newer);
});

test("reports a regressed release, a mixed deployment and a provider outage as typed smoke findings", async () => {
  const fake = providers();
  expect(await categories(fake, newer)).toEqual(["isolation"]);
  await fake.adapters.cloudflare.activate({ target: "site", release: older, signal });
  await fake.adapters.cloudflare.activate({ target: "workspace", release: older, signal });
  expect(await categories(fake, older)).toEqual(["isolation", "identity"]);
  await fake.adapters.render.activate({ target: "api", release: older, signal });
  expect(await fake.adapters.smoke({ release: older, signal })).toEqual({
    candidate: older,
    qualified: true,
    identities: fake.served(),
    findings: [],
  });
  fake.state.providerOutage = true;
  expect(await categories(fake, older)).toEqual(["unreachable"]);
});

test("reports surfaces serving another release as identity findings without a regressed release", async () => {
  const fake = createFakeReleaseProviders({
    retained: { site: [older, newer], workspace: [older], api: [older] },
    active: { site: newer, workspace: older, api: older },
    versions: { appliedMigrations: [], settingsVersion: 0 },
    regressedRevisions: [],
  });
  const report = parseSmokeReport(await fake.adapters.smoke({ release: older, signal }));
  expect(report.findings).toEqual([
    { category: "identity", surface: "site", expected: older, observed: newer },
    { category: "identity", surface: "guest", expected: older, observed: newer },
  ]);
});

test("replays queued faults once each, in order, then behaves normally", async () => {
  const fake = providers();
  fake.fail("versions", "error", "malformed");
  await expect(fake.adapters.readVersions(signal)).rejects.toThrow("versions unavailable");
  expect(await fake.adapters.readVersions(signal)).toEqual({ settingsVersion: "2" });
  expect(await fake.adapters.readVersions(signal)).toEqual(fake.state.versions);
  fake.fail("api", "hang");
  const settled = await Promise.race([
    fake.adapters.render.activate({ target: "api", release: older, signal }).then(() => "settled"),
    new Promise<string>((resolve) => {
      setTimeout(() => {
        resolve("pending");
      }, 5);
    }),
  ]);
  expect(settled).toBe("pending");
});
