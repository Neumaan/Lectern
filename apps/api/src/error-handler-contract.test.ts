import { INTERNAL_ERROR_MESSAGE, VALIDATION_ERROR_MESSAGE } from "@acme/api-contract";
import { ORPCError, ValidationError } from "@orpc/server";
import Fastify from "fastify";
import { expect, test } from "vitest";
import {
  mapErrorToPublicPayload,
  resolveRequestId,
  sendSanitizedFastifyError,
  toSanitizedOrpcError,
  type ApiRequestContext,
} from "./error-handler.ts";

const uuidPattern = /^[0-9a-f-]{36}$/u;

function badRequest(cause?: unknown) {
  return new ORPCError("BAD_REQUEST", { status: 400, cause });
}

function validationWith(issues: ConstructorParameters<typeof ValidationError>[0]["issues"]) {
  return new ValidationError({ message: "raw input", issues });
}

function createLog() {
  const entries: { errCode: string; requestId: string; message: string }[] = [];
  const log: ApiRequestContext["log"] = {
    error(bindings, message) {
      entries.push({ ...bindings, message });
    },
  };
  return { entries, log };
}

test.each(["AZaz09._-", "a".repeat(64)])("keeps safe request header %s", (header) => {
  expect(resolveRequestId({ "x-request-id": header })).toBe(header);
});

test.each(["", "!abc", "abc!", "a".repeat(65), "has space", ["ok"]])(
  "replaces unsafe request header %j with a UUID",
  (header) => {
    expect(resolveRequestId({ "x-request-id": header })).toMatch(uuidPattern);
  },
);

test("formats missing, numeric, safe string, unsafe string and object issue paths", () => {
  const validation = validationWith([
    { message: "missing path" },
    { path: [], message: "empty path" },
    { path: [0], message: "numeric path" },
    {
      path: ["safe_seg", "bad path", "path bad", "a".repeat(65), "", { key: "dotted-key" }, { key: 7 }],
      message: "mixed path",
    },
  ]);
  const mapped = mapErrorToPublicPayload(badRequest(validation), "req-paths");
  expect(mapped.status).toBe(400);
  expect(mapped.orpcCode).toBe("BAD_REQUEST");
  expect(mapped.payload.code).toBe("VALIDATION_ERROR");
  expect(mapped.payload.issues).toEqual([
    { path: "form", message: "Check the submitted values and try again." },
    { path: "form", message: "Check the submitted values and try again." },
    { path: "0", message: "Check this field and enter a valid value." },
    {
      path: "safe_seg.field.field.field.field.dotted-key.7",
      message: "Check this field and enter a valid value.",
    },
  ]);
});

test("omits issues when the cause is absent, unrelated, or has no issues", () => {
  const withoutCause = mapErrorToPublicPayload(badRequest(), "req-no-cause");
  expect(withoutCause).toEqual({
    status: 400,
    orpcCode: "BAD_REQUEST",
    payload: {
      code: "VALIDATION_ERROR",
      message: VALIDATION_ERROR_MESSAGE,
      requestId: "req-no-cause",
    },
  });
  const otherCause = mapErrorToPublicPayload(badRequest(new Error("nope")), "req-other");
  expect(otherCause.payload.issues).toBeUndefined();
  const emptyIssues = mapErrorToPublicPayload(badRequest(validationWith([])), "req-empty");
  expect(emptyIssues.payload.issues).toBeUndefined();
});

test("maps non-validation failures to sanitized internal errors", () => {
  const cases = [
    decoyBadRequest(),
    new ORPCError("NOT_FOUND", { status: 404 }),
    new Error("raw failure"),
    "plain rejection",
  ];
  for (const [index, error] of cases.entries()) {
    expect(mapErrorToPublicPayload(error, `req-${index}`)).toEqual({
      status: 500,
      orpcCode: "INTERNAL_SERVER_ERROR",
      payload: {
        code: "INTERNAL_ERROR",
        message: INTERNAL_ERROR_MESSAGE,
        requestId: `req-${index}`,
      },
    });
  }
});

function decoyBadRequest() {
  return Object.assign(new Error("not orpc"), { code: "BAD_REQUEST" });
}

test("sanitizes validation ORPC errors and logs the validation error code", () => {
  const { entries, log } = createLog();
  const error = badRequest(validationWith([{ path: ["name"], message: "secret" }]));
  const sanitized = toSanitizedOrpcError(error, { requestId: "req-orpc", log });
  expect(sanitized).toBeInstanceOf(ORPCError);
  expect(sanitized.code).toBe("BAD_REQUEST");
  expect(sanitized.status).toBe(400);
  expect(sanitized.message).toBe(VALIDATION_ERROR_MESSAGE);
  expect(sanitized.data).toEqual({
    code: "VALIDATION_ERROR",
    message: VALIDATION_ERROR_MESSAGE,
    requestId: "req-orpc",
    issues: [{ path: "name", message: "Check this field and enter a valid value." }],
  });
  expect(entries).toEqual([{ errCode: "VALIDATION_ERROR", requestId: "req-orpc", message: "Request failed" }]);
});

test("sends sanitized Fastify responses for internal and validation failures", async () => {
  const { entries, log } = createLog();
  const app = Fastify({ logger: false });
  app.get("/boom", (_request, reply) => sendSanitizedFastifyError(new Error("secret"), "req-fast", log, reply));
  app.get("/invalid", (_request, reply) =>
    sendSanitizedFastifyError(
      badRequest(validationWith([{ path: ["title"], message: "secret" }])),
      "req-fast",
      log,
      reply,
    ),
  );
  try {
    const failed = await app.inject({ method: "GET", url: "/boom" });
    expect(failed.statusCode).toBe(500);
    expect(failed.json()).toEqual({
      code: "INTERNAL_ERROR",
      message: INTERNAL_ERROR_MESSAGE,
      requestId: "req-fast",
    });
    const invalid = await app.inject({ method: "GET", url: "/invalid" });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toEqual({
      code: "VALIDATION_ERROR",
      message: VALIDATION_ERROR_MESSAGE,
      requestId: "req-fast",
      issues: [{ path: "title", message: "Check this field and enter a valid value." }],
    });
    expect(entries).toEqual([
      { errCode: "INTERNAL_ERROR", requestId: "req-fast", message: "Request failed" },
      { errCode: "VALIDATION_ERROR", requestId: "req-fast", message: "Request failed" },
    ]);
  } finally {
    await app.close();
  }
});
