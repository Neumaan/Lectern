import { expect, test } from "vitest";
import { offlineEnvironmentViolations, requiredChecksVerdict, revisionReport } from "./pr-checks.ts";

const revision = "97f01e2a5c3d4b6e8f9012345678901234567890";

function needs(results: Record<string, string>) {
  return JSON.stringify(
    Object.fromEntries(Object.entries(results).map(([job, result]) => [job, { result, outputs: {} }])),
  );
}

test("a failing required job blocks the release decision for the tested revision", () => {
  const verdict = requiredChecksVerdict(
    needs({ promotion: "success", source: "success", browser: "failure" }),
    revision,
  );
  expect(verdict.passed).toBe(false);
  expect(verdict.report).toBe(
    [
      `Required checks failed for ${revision}.`,
      "- browser: failure",
      "- promotion: success",
      "- source: success",
    ].join("\n"),
  );
});

test("only a full set of successful required jobs passes the release decision", () => {
  expect(requiredChecksVerdict(needs({ source: "success", browser: "success" }), revision)).toEqual({
    passed: true,
    report: [`Required checks passed for ${revision}.`, "- browser: success", "- source: success"].join("\n"),
  });
  expect(requiredChecksVerdict(needs({ source: "success", browser: "cancelled" }), revision).passed).toBe(false);
  expect(requiredChecksVerdict(needs({ source: "success", browser: "skipped" }), revision).passed).toBe(false);
  expect(requiredChecksVerdict("{}", revision)).toEqual({
    passed: false,
    report: `Required checks failed for ${revision}.`,
  });
});

test("an offline pull request job rejects provider credentials and hosted Neon by name only", () => {
  const secret = "synthetic-provider-value";
  const env = {
    APP_ENVIRONMENT: "ci",
    PATH: "/usr/bin",
    GITHUB_SHA: revision,
    APP_DATABASE_URL: "postgresql://slides_app:pw@127.0.0.1:5432/slides",
    CLERK_SECRET_KEY: secret,
    VITE_CLERK_PUBLISHABLE_KEY: "pk_test_synthetic",
    R2_ACCESS_KEY_ID: secret,
    INFISICAL_TOKEN: secret,
    MIGRATION_DATABASE_URL: `postgresql://owner:${secret}@ep-quiet-1.us-east-1.aws.neon.tech/slides`,
  };
  expect(offlineEnvironmentViolations(env)).toEqual([
    "CLERK_SECRET_KEY",
    "INFISICAL_TOKEN",
    "MIGRATION_DATABASE_URL",
    "R2_ACCESS_KEY_ID",
    "VITE_CLERK_PUBLISHABLE_KEY",
  ]);
  expect(offlineEnvironmentViolations({ PATH: "/usr/bin" })).toEqual([]);
  expect(offlineEnvironmentViolations({ APP_ENVIRONMENT: "staging" })).toEqual(["APP_ENVIRONMENT"]);
  expect(offlineEnvironmentViolations({ APP_ENVIRONMENT: "production" })).toEqual(["APP_ENVIRONMENT"]);
  expect(offlineEnvironmentViolations({ APP_ENVIRONMENT: "local" })).toEqual([]);
  expect(
    offlineEnvironmentViolations({ APP_ENVIRONMENT: "ci", AUTH_MODE: "clerk", READINESS_TOKEN: secret }),
  ).toEqual(["AUTH_MODE", "READINESS_TOKEN"]);
  expect(offlineEnvironmentViolations({ APP_ENVIRONMENT: "ci", HOME: "/home/runner" })).toEqual([]);
  expect(offlineEnvironmentViolations({ APP_ENVIRONMENT: "ci", UNSET_VALUE: undefined })).toEqual([]);
});

test("the job reports the exact pull request head and rejects a merge or missing revision", () => {
  const merge = "1111111111111111111111111111111111111111";
  expect(revisionReport(revision, `${revision}\n`)).toEqual({
    matched: true,
    report: `Tested revision ${revision}.`,
  });
  expect(revisionReport(revision, merge)).toEqual({
    matched: false,
    report: `Checked out ${merge}, expected pull request head ${revision}.`,
  });
  expect(revisionReport("", merge)).toEqual({ matched: false, report: "Missing pull request head SHA." });
  expect(revisionReport("0000000000000000000000000000000000000000", merge).matched).toBe(false);
  expect(revisionReport(`${revision}0`, `${revision}0`).matched).toBe(false);
  const sha256 = revision + "a1b2c3d4e5f60718293a4b5c";
  expect(revisionReport(sha256, sha256)).toEqual({ matched: true, report: `Tested revision ${sha256}.` });
});
