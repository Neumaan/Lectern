import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { createGitHubApiFake } from "../../tests/fakes/github-api.ts";
import { runRelease } from "./cli.ts";
import { parseSmokeReport } from "./smoke.ts";

const candidate = "3".repeat(40);
const fake = createGitHubApiFake({
  repository: "owner/slides",
  token: "fixture-token",
  branch: { name: "stage", commits: ["2".repeat(40), candidate] },
  checkRuns: { [candidate]: [{ name: "Required checks", status: "completed", conclusion: "success" }] },
});
afterEach(() => fake.close());

async function environment(extra: Record<string, string> = {}) {
  const folder = await mkdtemp(join(tmpdir(), "slides-release-cli-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const unreachable = "http://127.0.0.1:9";
  const files = {
    predecessor: join(folder, "predecessor.json"),
    report: join(folder, "smoke.json"),
    summary: join(folder, "summary.md"),
    output: join(folder, "output.txt"),
  };
  const env = {
    RELEASE_CANDIDATE: candidate,
    RELEASE_BRANCH: "stage",
    RELEASE_REQUIRED_CHECKS: "Required checks\n",
    RELEASE_API_ORIGIN: unreachable,
    RELEASE_SITE_ORIGIN: unreachable,
    RELEASE_GUEST_ORIGIN: unreachable,
    RELEASE_WORKSPACE_ORIGIN: unreachable,
    RELEASE_GUEST_PATH: "/unavailable-artifact/unavailable-content",
    RELEASE_REQUEST_TIMEOUT_MS: "2000",
    RELEASE_PREDECESSOR_FILE: files.predecessor,
    MIGRATION_RESULT: "not-run",
    RELEASE_SMOKE_REPORT: files.report,
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REPOSITORY: "owner/slides",
    GITHUB_API_URL: await fake.start(),
    GITHUB_TOKEN: "fixture-token",
    GITHUB_STEP_SUMMARY: files.summary,
    GITHUB_OUTPUT: files.output,
    ...extra,
  };
  const read = async (path: string) => (existsSync(path) ? readFile(path, "utf8") : "");
  return { env, files, read };
}

const clock = () => new Date("2026-12-26T06:30:00.000Z");

test("admits a manual candidate and writes its predecessor record and job output", async () => {
  const { env, files, read } = await environment();
  expect(await runRelease("gate", env, clock)).toBe(0);
  const record = {
    schemaVersion: 1,
    candidate,
    recordedAt: "2026-12-26T06:30:00.000Z",
    status: "none",
    reason: "unidentified-surface",
  };
  expect(JSON.parse(await read(files.predecessor))).toEqual(record);
  expect(await read(files.output)).toBe(`verdict=ready-to-migrate\npredecessor=${JSON.stringify(record)}\n`);
  expect(await read(files.summary)).toContain(`Release gate: ready-to-migrate for ${candidate}.`);
});

test("refuses an automatic trigger and writes no predecessor", async () => {
  const { env, files, read } = await environment({ GITHUB_EVENT_NAME: "push" });
  expect(await runRelease("gate", env, clock)).toBe(1);
  expect(existsSync(files.predecessor)).toBe(false);
  expect(await read(files.summary)).toContain(
    "- Releases start only from a manual workflow_dispatch run, not push.",
  );
});

test("keeps a sanitized smoke report that does not qualify an unreachable release", async () => {
  const { env, files, read } = await environment();
  expect(await runRelease("smoke", env, clock)).toBe(1);
  const report = parseSmokeReport(JSON.parse(await read(files.report)));
  expect(report).toMatchObject({ candidate, qualified: false, identities: { api: null } });
  expect(report.findings.filter((finding) => finding.category === "https")).toEqual(
    ["api", "site", "guest", "workspace"].map((surface) => ({ category: "https", surface })),
  );
  expect(report.findings.filter((finding) => finding.category === "admin-route")).toEqual([]);
  expect(await read(files.report)).not.toContain("127.0.0.1");
  for (const [method, path] of [
    ["POST", "/internal/config/publish"],
    ["GET", "/internal/config/history"],
    ["GET", "/internal/events/state"],
  ]) {
    expect(report.findings).toContainEqual({ category: "unreachable", surface: "api", method, path });
    expect(await read(files.summary)).toContain(`- unreachable: api ${method} ${path} was unreachable.`);
  }
  expect(await read(files.summary)).toContain(`Release smoke: not qualified for ${candidate}.`);
  expect(await read(files.output)).toBe(`qualified=false\nreport=${JSON.stringify(report)}\n`);
});

test.each(["failure", "cancelled", "skipped"])(
  "refuses deployment when the migration job result is %s",
  async (result) => {
    const { env, files, read } = await environment({ MIGRATION_RESULT: result });
    expect(await runRelease("gate", env, clock)).toBe(1);
    expect(await read(files.summary)).toContain(`- Migrations ended with ${result}. Deployment stops.`);
    expect(await read(files.output)).toBe("verdict=refused\n");
  },
);

test("admits deployment only after a successful migration", async () => {
  const { env, read, files } = await environment({ MIGRATION_RESULT: "success" });
  expect(await runRelease("gate", env, clock)).toBe(0);
  expect(await read(files.output)).toContain("verdict=ready-to-deploy\n");
});

test("stops before migration when release origins do not match staging", async () => {
  const { env, files, read } = await environment({ STAGING_BASE_DOMAIN: "example.test" });
  const errors: string[] = [];
  expect(await runRelease("gate", env, clock, (message) => errors.push(message))).toBe(1);
  expect(errors).toEqual(["Release gate stopped: Release origins do not match the staging inventory.\n"]);
  expect(await read(files.output)).toBe("");
});

test("compares the post-migration predecessor with the admitted candidate", async () => {
  const { env, files, read } = await environment();
  expect(await runRelease("gate", env, clock)).toBe(0);
  const initial = await read(files.predecessor);
  const afterMigration = { ...env, MIGRATION_RESULT: "success", RELEASE_PREDECESSOR: initial };
  expect(await runRelease("gate", afterMigration, clock)).toBe(0);
  const stale = { ...afterMigration, RELEASE_PREDECESSOR: initial.replace(candidate, "a".repeat(40)) };
  const errors: string[] = [];
  expect(await runRelease("gate", stale, clock, (message) => errors.push(message))).toBe(1);
  expect(errors).toEqual(["Release gate stopped: The staging predecessor changed during migrations.\n"]);
});

test("requires the migration result instead of assuming migrations have not run", async () => {
  const { env } = await environment();
  const { MIGRATION_RESULT: _omitted, ...withoutResult } = env;
  let message = "";
  expect(await runRelease("gate", withoutResult, clock, (text) => (message += text))).toBe(2);
  expect(message).toBe("Invalid release settings: MIGRATION_RESULT.\n");
});

test("lists invalid settings by name without echoing their values", async () => {
  const { env } = await environment({ RELEASE_REQUEST_TIMEOUT_MS: "soon", GITHUB_TOKEN: "" });
  let message = "";
  expect(await runRelease("gate", env, clock, (text) => (message += text))).toBe(2);
  expect(message).toBe("Invalid release settings: RELEASE_REQUEST_TIMEOUT_MS, GITHUB_TOKEN.\n");
  expect(await runRelease("deploy", env, clock, (text) => (message = text))).toBe(2);
  expect(message).toBe("Use gate or smoke.\n");
});

test("refuses a process HTTP budget outside its bounds as an invalid setting", async () => {
  const { env } = await environment({ HTTP_MAX_ATTEMPTS: "0" });
  let message = "";
  expect(await runRelease("gate", env, clock, (text) => (message += text))).toBe(2);
  expect(message).toMatch(/^Invalid release settings: Invalid HTTP_MAX_ATTEMPTS\./u);
});

test("names a missing smoke report path as an invalid setting before probing any surface", async () => {
  const { env, files, read } = await environment();
  const { RELEASE_SMOKE_REPORT: _omitted, ...withoutReport } = env;
  let message = "";
  expect(await runRelease("smoke", withoutReport, clock, (text) => (message += text))).toBe(2);
  expect(message).toBe("Invalid release settings: RELEASE_SMOKE_REPORT.\n");
  expect(existsSync(files.report)).toBe(false);
  expect(await read(files.summary)).toBe("");
});

test("writes usage to standard error when called without an error writer", async () => {
  const errors: string[] = [];
  vi.spyOn(process.stderr, "write").mockImplementation((text) => errors.push(String(text)) > 0);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  expect(await runRelease(undefined, {})).toBe(2);
  expect(errors).toEqual(["Use gate or smoke.\n"]);
});

test("publishes the gate verdict only to standard output outside GitHub Actions", async () => {
  const { env, files, read } = await environment();
  const { GITHUB_STEP_SUMMARY: _summary, GITHUB_OUTPUT: _output, ...local } = env;
  const printed: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((text) => printed.push(String(text)) > 0);
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  expect(await runRelease("gate", local, clock)).toBe(0);
  expect(printed.join("")).toContain(`Release gate: ready-to-migrate for ${candidate}.`);
  expect(await read(files.summary)).toBe("");
  expect(await read(files.output)).toBe("");
  expect(JSON.parse(await read(files.predecessor))).toMatchObject({ candidate, status: "none" });
});
