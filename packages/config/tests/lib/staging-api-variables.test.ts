import { expect, test } from "vitest";
import { stagingApiConstants, stagingApiDerivedVariables, stagingDeclaration } from "../../index.ts";

test("declares which API variables are constants and which derive from the owner's inputs", () => {
  expect(stagingApiConstants(stagingDeclaration)).toEqual({
    APP_ENVIRONMENT: "staging",
    DB_CONNECT_TIMEOUT_MS: "3000",
    DB_IDLE_TIMEOUT_MS: "10000",
    DB_STATEMENT_TIMEOUT_MS: "5000",
    DB_MAX_CONNECTIONS: "4",
    AUTH_MODE: "clerk",
    OPERATOR_HARNESS: "false",
    PUBLIC_SETTINGS_R2_BUCKET: "lectern-staging-settings",
  });
  expect(stagingApiDerivedVariables).toEqual([
    "APP_DATABASE_TARGET",
    "WORKSPACE_ORIGIN",
    "PUBLIC_SITE_ORIGIN",
    "CLERK_ISSUER",
    "PUBLIC_SETTINGS_R2_ENDPOINT",
    "OPERATIONS_TENANT_ID",
  ]);
});
