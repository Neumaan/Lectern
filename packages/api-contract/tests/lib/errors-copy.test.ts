import { expect, test } from "vitest";
import {
  FORBIDDEN_ORIGIN_MESSAGE,
  INTERNAL_ERROR_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  publicErrorCodeSchema,
  publicErrorPayloadSchema,
  publicFieldIssueSchema,
  resolveWorkspaceSettingsError,
} from "../../index.ts";

test("exports the approved public error copy verbatim", () => {
  expect(WORKSPACE_SETTINGS_ERROR_MESSAGE).toBe("We couldn’t load your workspace settings. Try again.");
  expect(WORKSPACE_SETTINGS_FALLBACK_MESSAGE).toBe("We couldn’t reach the workspace service. Try again.");
  expect(VALIDATION_ERROR_MESSAGE).toBe("Check the highlighted fields and try again.");
  expect(INTERNAL_ERROR_MESSAGE).toBe("Something went wrong. Try again.");
  expect(FORBIDDEN_ORIGIN_MESSAGE).toBe("Origin is not allowed.");
});

test("accepts each public error code and rejects unknown codes", () => {
  for (const code of ["VALIDATION_ERROR", "FORBIDDEN", "INTERNAL_ERROR"]) {
    expect(publicErrorCodeSchema.safeParse(code).success).toBe(true);
  }
  expect(publicErrorCodeSchema.safeParse("UNAUTHORIZED").success).toBe(false);
  expect(publicErrorCodeSchema.safeParse("").success).toBe(false);
});

test("requires non-empty bounded field issue paths and messages", () => {
  expect(publicFieldIssueSchema.safeParse({ path: "title", message: "Required field" }).success).toBe(true);
  expect(publicFieldIssueSchema.safeParse({ path: "a", message: "b" }).success).toBe(true);
  expect(publicFieldIssueSchema.safeParse({ path: "", message: "Required" }).success).toBe(false);
  expect(publicFieldIssueSchema.safeParse({ path: "title", message: "" }).success).toBe(false);
  expect(publicFieldIssueSchema.safeParse({ path: "title" }).success).toBe(false);
});

test("validates optional public error issues and rejects unknown payload fields", () => {
  const withIssues = publicErrorPayloadSchema.safeParse({
    code: "VALIDATION_ERROR",
    message: "Check the highlighted fields and try again.",
    requestId: "req-1",
    issues: [{ path: "artifactTypes.0.key", message: "Invalid key" }],
  });
  expect(withIssues.success).toBe(true);
  const invalidIssue = publicErrorPayloadSchema.safeParse({
    code: "VALIDATION_ERROR",
    message: "Check the highlighted fields and try again.",
    requestId: "req-1",
    issues: [{ path: "", message: "Invalid" }],
  });
  expect(invalidIssue.success).toBe(false);
  const missingRequestId = publicErrorPayloadSchema.safeParse({
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Try again.",
  });
  expect(missingRequestId.success).toBe(false);
});

test("resolves direct or wrapped public error payloads with request IDs", () => {
  expect(
    resolveWorkspaceSettingsError({ code: "VALIDATION_ERROR", message: "Raw", requestId: "req-direct" }),
  ).toEqual({ message: WORKSPACE_SETTINGS_ERROR_MESSAGE, requestId: "req-direct" });
  expect(
    resolveWorkspaceSettingsError({
      data: null,
      code: "INTERNAL_ERROR",
      message: "Raw",
      requestId: "req-fallback-object",
    }),
  ).toEqual({ message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE });
  expect(resolveWorkspaceSettingsError({ data: { code: "INTERNAL_ERROR", requestId: "req" } })).toEqual({
    message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  });
});

test("falls back safely for null, primitive and malformed error candidates", () => {
  expect(resolveWorkspaceSettingsError(null)).toEqual({ message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE });
  expect(resolveWorkspaceSettingsError(undefined)).toEqual({ message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE });
  expect(resolveWorkspaceSettingsError("secret raw text")).toEqual({
    message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  });
  expect(resolveWorkspaceSettingsError(42)).toEqual({ message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE });
  expect(resolveWorkspaceSettingsError({ data: "secret payload" })).toEqual({
    message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  });
});
