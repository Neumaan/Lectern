import type { PublicFieldIssue } from "@acme/api-contract";
import { expect, test } from "vitest";
import { readFieldError, readServiceError } from "./rpc-errors.ts";

const fallback = "We couldn’t save. Try again.";
const messages = { required: "Enter a name.", too_long: "Use {max} characters or fewer.", expired: "Ask again." };

function rpcError(code: string, issues?: PublicFieldIssue[]) {
  const data = { code, message: "Check the highlighted fields and try again.", requestId: "req-1" };
  return { status: 400, data: issues === undefined ? data : { ...data, issues } };
}

const issue = (path: string, rest: Omit<PublicFieldIssue, "path" | "message">) => ({
  path,
  message: "server text",
  ...rest,
});

test("names the problem at the requested field in published copy, with the length the API enforced", () => {
  const error = rpcError("VALIDATION_ERROR", [
    issue("theme", { code: "required" }),
    issue("displayName", { code: "too_long", limit: 40 }),
  ]);
  expect(readFieldError(error, "displayName", messages, fallback)).toBe("Use 40 characters or fewer.");
  expect(readFieldError(error, "theme", messages, fallback)).toBe("Enter a name.");
  expect(readFieldError(error, "timeZone", messages, fallback)).toBe(fallback);
});

test("never shows the API's own text when no published copy covers the problem", () => {
  for (const rest of [{}, { code: "not_offered" }, { code: "too_long" }] as const) {
    const error = rpcError("VALIDATION_ERROR", [issue("displayName", rest)]);
    expect(readFieldError(error, "displayName", messages, fallback), JSON.stringify(rest)).toBe(fallback);
    expect(readServiceError(error, "displayName", messages, fallback)).toEqual({
      reauthRequired: false,
      message: fallback,
    });
  }
});

test("uses the fallback for errors that carry no public error payload", () => {
  for (const error of [
    null,
    "offline",
    new Error("socket hang up"),
    { data: null },
    rpcError("VALIDATION_ERROR"),
    rpcError("REVERIFICATION_REQUIRED", [issue("email", { code: "required" })]),
    { data: { ...rpcError("VALIDATION_ERROR").data, debug: "stack" } },
  ]) {
    expect(readFieldError(error, "email", messages, fallback), JSON.stringify(error)).toBe(fallback);
  }
});

test("reports a reverification error as needing a fresh sign-in, whatever its issues", () => {
  for (const issues of [undefined, [issue("email", { code: "required" })]]) {
    const error = rpcError("REVERIFICATION_REQUIRED", issues);
    expect(readServiceError(error, "email", messages, fallback)).toEqual({ reauthRequired: true });
  }
});

test("reads a service field issue or falls back for other service errors", () => {
  const refused = rpcError("VALIDATION_ERROR", [issue("code", { code: "expired" })]);
  const shown = (error: unknown, path: string) => readServiceError(error, path, messages, fallback);
  expect(shown(refused, "code")).toEqual({ reauthRequired: false, message: "Ask again." });
  expect(shown(refused, "email")).toEqual({ reauthRequired: false, message: fallback });
  expect(shown(rpcError("RATE_LIMITED"), "email")).toEqual({ reauthRequired: false, message: fallback });
  expect(shown(new Error("network down"), "email")).toEqual({ reauthRequired: false, message: fallback });
});
