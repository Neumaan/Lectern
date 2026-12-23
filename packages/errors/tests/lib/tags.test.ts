import { expect, test } from "vitest";
import {
  CancelledFailure,
  ConnectionFailure,
  ForbiddenFailure,
  InternalFailure,
  InvalidResponseFailure,
  NotFoundFailure,
  RateLimitedFailure,
  TimeoutFailure,
  UnauthorizedFailure,
  UpstreamFailure,
  ValidationFailure,
  isAppError,
} from "../../index.ts";

test("tags every domain failure class with its exact discriminant", () => {
  const errors = [
    [new ValidationFailure({ code: "VALIDATION_ERROR", fields: [] }), "ValidationFailure"],
    [new UnauthorizedFailure({ code: "UNAUTHORIZED" }), "UnauthorizedFailure"],
    [new ForbiddenFailure({ code: "FORBIDDEN", reason: "origin" }), "ForbiddenFailure"],
    [new NotFoundFailure({ code: "NOT_FOUND" }), "NotFoundFailure"],
    [new RateLimitedFailure({ code: "RATE_LIMITED" }), "RateLimitedFailure"],
    [new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true }), "UpstreamFailure"],
    [new TimeoutFailure({ code: "TIMEOUT", deadlineMs: 1_000 }), "TimeoutFailure"],
    [new CancelledFailure({ code: "CANCELLED" }), "CancelledFailure"],
    [new ConnectionFailure({ code: "CONNECTION_FAILED" }), "ConnectionFailure"],
    [new InvalidResponseFailure({ code: "INVALID_RESPONSE" }), "InvalidResponseFailure"],
    [new InternalFailure({ code: "INTERNAL_ERROR" }), "InternalFailure"],
  ] as const;
  for (const [error, tag] of errors) {
    expect(error._tag).toBe(tag);
    expect(isAppError(error)).toBe(true);
  }
});
