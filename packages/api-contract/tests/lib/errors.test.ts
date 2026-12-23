import { expect, test } from "vitest";
import {
  WORKSPACE_SETTINGS_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  publicErrorPayloadSchema,
  resolveWorkspaceSettingsError,
} from "../../index.ts";

test("validates only approved public error fields", () => {
  const valid = publicErrorPayloadSchema.safeParse({
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Try again.",
    requestId: "req-123",
  });
  expect(valid.success).toBe(true);
  const leaked = publicErrorPayloadSchema.safeParse({
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Try again.",
    requestId: "req-123",
    stack: "Error: secret",
  });
  expect(leaked.success).toBe(false);
});

test("returns approved English copy and request ID for recognized API errors", () => {
  expect(
    resolveWorkspaceSettingsError({
      data: { code: "INTERNAL_ERROR", message: "Untrusted detail", requestId: "req-abc" },
    }),
  ).toEqual({ message: WORKSPACE_SETTINGS_ERROR_MESSAGE, requestId: "req-abc" });
});

test("falls back to approved copy for unrecognized errors without echoing raw text", () => {
  expect(resolveWorkspaceSettingsError(new Error("ECONNREFUSED secret-host"))).toEqual({
    message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  });
  expect(resolveWorkspaceSettingsError({ status: 502, message: "raw proxy body" })).toEqual({
    message: WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  });
});
