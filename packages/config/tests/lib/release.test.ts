import { expect, test } from "vitest";
import { parseReleaseIdentity, releaseIdentityHeader } from "../../index.ts";

const sha1 = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
const sha256 = "a".repeat(64);

test("reads the build revision as the release identity", () => {
  expect(parseReleaseIdentity({ APP_ENVIRONMENT: "staging", RELEASE_IDENTITY: sha1 })).toBe(sha1);
  expect(parseReleaseIdentity({ APP_ENVIRONMENT: "production", RELEASE_IDENTITY: sha256 })).toBe(sha256);
  expect(releaseIdentityHeader).toBe("x-release-identity");
});

test("leaves local and CI builds unidentified when no revision is supplied", () => {
  expect(parseReleaseIdentity({ APP_ENVIRONMENT: "local" })).toBeUndefined();
  expect(parseReleaseIdentity({ APP_ENVIRONMENT: "ci" })).toBeUndefined();
  expect(parseReleaseIdentity({ RELEASE_IDENTITY: sha1 })).toBe(sha1);
});

// Render sets RENDER_GIT_COMMIT at build time and run time to the commit it deployed.
test("reads the commit Render deployed when the build names no revision", () => {
  expect(parseReleaseIdentity({ APP_ENVIRONMENT: "staging", RENDER_GIT_COMMIT: sha1 })).toBe(sha1);
  expect(
    parseReleaseIdentity({ APP_ENVIRONMENT: "staging", RENDER_GIT_COMMIT: sha1, RELEASE_IDENTITY: sha1 }),
  ).toBe(sha1);
});

test("refuses a set revision that differs from the commit Render deployed", () => {
  // A RELEASE_IDENTITY saved on the service would outlive the next deploy and misreport the revision.
  expect(() =>
    parseReleaseIdentity({
      APP_ENVIRONMENT: "staging",
      RENDER_GIT_COMMIT: sha1,
      RELEASE_IDENTITY: "b".repeat(40),
    }),
  ).toThrow("RELEASE_IDENTITY names a different commit than RENDER_GIT_COMMIT.");
});

test.each([
  [{ APP_ENVIRONMENT: "staging" }],
  [{ APP_ENVIRONMENT: "staging", RENDER_GIT_COMMIT: "5e316f6" }],
  [{ APP_ENVIRONMENT: "production", RELEASE_IDENTITY: "" }],
  [{ RELEASE_IDENTITY: "stage" }],
  [{ RELEASE_IDENTITY: "5e316f6" }],
  [{ RELEASE_IDENTITY: sha1.toUpperCase() }],
  [{ RELEASE_IDENTITY: "0".repeat(40) }],
])("rejects a missing or ambiguous hosted revision %o", (env) => {
  expect(() => parseReleaseIdentity(env)).toThrow("Invalid RELEASE_IDENTITY");
});
