import { expect, test } from "vitest";
import { parseWorkspaceProxySecretEnv, stagingDeclaration } from "../../index.ts";

const secret = "a".repeat(32);

test("reads the workspace proxy secret and leaves it unset when the environment has none", () => {
  expect(parseWorkspaceProxySecretEnv({ WORKSPACE_PROXY_SECRET: secret })).toBe(secret);
  expect(parseWorkspaceProxySecretEnv({})).toBeUndefined();
});

test("refuses a short, long or unprintable secret without echoing it", () => {
  for (const value of ["", "short-secret", "b".repeat(257), `${secret} with spaces`]) {
    expect(() => parseWorkspaceProxySecretEnv({ WORKSPACE_PROXY_SECRET: value })).toThrow(
      /^Invalid WORKSPACE_PROXY_SECRET\. Supply 32 to 256 printable characters without spaces\.$/u,
    );
  }
});

test("staging declares the secret for the API that checks it and the Worker that sends it", () => {
  expect(stagingDeclaration.secrets.api).toContain("WORKSPACE_PROXY_SECRET");
  expect(stagingDeclaration.secrets.workspace).toContain("WORKSPACE_PROXY_SECRET");
});
