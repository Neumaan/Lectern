import { describe, expect, test } from "vitest";
import {
  InternalFailure,
  NotFoundFailure,
  Result,
  ValidationFailure,
  isAppError,
  matchError,
  type AppError,
} from "../index.ts";

function runSyncWorkflow(valid: boolean, visited: string[]) {
  return Result.gen(function* () {
    visited.push("first");
    if (!valid) {
      return yield* Result.err(new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["title"] }));
    }
    visited.push("second");
    return Result.ok("saved");
  });
}

test("short-circuits synchronous Result.gen and skips later steps", () => {
  const visited: string[] = [];
  const failed = runSyncWorkflow(false, visited);
  expect(failed.isErr()).toBe(true);
  expect(visited).toEqual(["first"]);
  if (failed.isErr()) {
    expect(isAppError(failed.error)).toBe(true);
    expect(failed.error._tag).toBe("ValidationFailure");
    expect(failed.error.fields).toEqual(["title"]);
  }
  const ok = runSyncWorkflow(true, visited);
  expect(ok.isOk()).toBe(true);
  expect(visited).toEqual(["first", "first", "second"]);
});

function toHttpStatus(error: AppError): number {
  return matchError(error, {
    ValidationFailure: () => 400,
    UnauthorizedFailure: () => 401,
    ForbiddenFailure: () => 403,
    ReverificationRequiredFailure: () => 403,
    NotFoundFailure: () => 404,
    RateLimitedFailure: () => 429,
    UpstreamFailure: () => 502,
    TimeoutFailure: () => 504,
    CancelledFailure: () => 499,
    ConnectionFailure: () => 503,
    InvalidResponseFailure: () => 502,
    InternalFailure: () => 500,
  });
}

describe("async better-result composition", () => {
  test("short-circuits async Result.gen and matches tagged errors exhaustively", async () => {
    const visited: string[] = [];
    const step = (error?: AppError): Promise<Result<number, AppError>> => {
      const outcome = error ? Result.err(error) : Result.ok(7);
      return Promise.resolve(outcome);
    };
    const result = await Result.gen(async function* () {
      visited.push("load");
      const first = yield* Result.await(step(new NotFoundFailure({ code: "NOT_FOUND" })));
      visited.push("update");
      const second = yield* Result.await(step(new InternalFailure({ code: "INTERNAL_ERROR" })));
      return Result.ok(first + second);
    });
    expect(visited).toEqual(["load"]);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(toHttpStatus(result.error)).toBe(404);
  });
});
