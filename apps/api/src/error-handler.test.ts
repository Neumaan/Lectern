import { INTERNAL_ERROR_MESSAGE, VALIDATION_ERROR_MESSAGE } from "@acme/api-contract";
import { ValidationFailure } from "@acme/errors";
import { ORPCError, ValidationError } from "@orpc/server";
import { expect, test } from "vitest";
import { mapErrorToPublicPayload, resolveRequestId, toSanitizedOrpcError } from "./error-handler.ts";

test("reuses valid x-request-id headers and replaces unsafe values", () => {
  expect(resolveRequestId({ "x-request-id": "req_abc-123.4" })).toBe("req_abc-123.4");
  expect(resolveRequestId({ "x-request-id": "bad header value\n" }, () => "generated-id")).toBe("generated-id");
  const generated = resolveRequestId({ "x-request-id": "bad header value\n" });
  expect(generated).toMatch(/^[0-9a-f-]{36}$/u);
});

test("maps validation errors to safe field paths without raw input text", () => {
  const validation = new ValidationError({
    message: "raw-secret-input-value",
    issues: [{ path: ["profile", { key: "email" }], message: "must not leak raw-secret" }],
  });
  const mapped = mapErrorToPublicPayload(
    new ORPCError("BAD_REQUEST", { status: 400, cause: validation }),
    "req-1",
  );
  expect(mapped).toEqual({
    status: 400,
    orpcCode: "BAD_REQUEST",
    payload: {
      code: "VALIDATION_ERROR",
      message: VALIDATION_ERROR_MESSAGE,
      requestId: "req-1",
      issues: [{ path: "profile.email", message: "Check this field and enter a valid value." }],
    },
  });
});

test("logs only safe code and request ID for unexpected failures", () => {
  const logged: { errCode: string; requestId: string; message: string }[] = [];
  const sanitized = toSanitizedOrpcError(new Error("database password leaked"), {
    requestId: "req-99",
    log: {
      error(bindings, message) {
        logged.push({ ...bindings, message });
      },
    },
  });
  expect(sanitized.status).toBe(500);
  expect(sanitized.data).toEqual({
    code: "INTERNAL_ERROR",
    message: INTERNAL_ERROR_MESSAGE,
    requestId: "req-99",
  });
  expect(logged).toEqual([{ errCode: "INTERNAL_ERROR", requestId: "req-99", message: "Request failed" }]);
});

test("maps ValidationFailure with field issues without leaking input text", () => {
  const mapped = mapErrorToPublicPayload(
    new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["personalInstructions"],
      issues: [
        {
          path: "personalInstructions",
          message: "Personal instructions must be 250 characters or fewer.",
        },
      ],
    }),
    "req-2",
  );
  expect(mapped).toEqual({
    status: 400,
    orpcCode: "BAD_REQUEST",
    payload: {
      code: "VALIDATION_ERROR",
      message: VALIDATION_ERROR_MESSAGE,
      requestId: "req-2",
      issues: [
        {
          path: "personalInstructions",
          message: "Personal instructions must be 250 characters or fewer.",
        },
      ],
    },
  });
});

test("maps Fastify malformed JSON, media type, and missing content-type errors to sanitized 400", () => {
  for (const [code, statusCode] of [
    ["FST_ERR_CTP_INVALID_JSON_BODY", 400],
    ["FST_ERR_CTP_INVALID_MEDIA_TYPE", 415],
    ["FST_ERR_ROUTE_MISSING_CONTENT_TYPE", 400],
  ] as const) {
    expect(mapErrorToPublicPayload({ code, statusCode, message: "internal detail" }, "req-ctp")).toEqual({
      status: 400,
      orpcCode: "BAD_REQUEST",
      payload: {
        code: "VALIDATION_ERROR",
        message: VALIDATION_ERROR_MESSAGE,
        requestId: "req-ctp",
      },
    });
  }
});
