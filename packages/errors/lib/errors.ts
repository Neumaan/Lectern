import { Err, Ok, Result, TaggedError, isTaggedError, matchError } from "better-result";

// Source: https://github.com/dmmulroy/better-result/releases/tag/v3.0.0
export class ValidationFailure extends TaggedError("ValidationFailure")<{
  readonly code: "VALIDATION_ERROR";
  readonly fields: readonly string[];
  readonly issues?: readonly {
    readonly path: string;
    readonly message: string;
    readonly code?: string;
    readonly limit?: number;
  }[];
}> {}

export class UnauthorizedFailure extends TaggedError("UnauthorizedFailure")<{
  readonly code: "UNAUTHORIZED";
}> {}

export class ForbiddenFailure extends TaggedError("ForbiddenFailure")<{
  readonly code: "FORBIDDEN";
  readonly reason: string;
}> {}

export class ReverificationRequiredFailure extends TaggedError("ReverificationRequiredFailure")<{
  readonly code: "REVERIFICATION_REQUIRED";
}> {}

export class NotFoundFailure extends TaggedError("NotFoundFailure")<{
  readonly code: "NOT_FOUND";
}> {}

export class RateLimitedFailure extends TaggedError("RateLimitedFailure")<{
  readonly code: "RATE_LIMITED";
  readonly retryAfterMs?: number;
}> {}

export class UpstreamFailure extends TaggedError("UpstreamFailure")<{
  readonly code: "UPSTREAM_ERROR";
  readonly status?: number;
  /** The provider's own error code, such as `NOT_FOUND`. It never holds free text. */
  readonly providerCode?: string;
  readonly retryable: boolean;
}> {}

export class TimeoutFailure extends TaggedError("TimeoutFailure")<{
  readonly code: "TIMEOUT";
  readonly deadlineMs: number;
}> {}

export class CancelledFailure extends TaggedError("CancelledFailure")<{
  readonly code: "CANCELLED";
}> {}

export class ConnectionFailure extends TaggedError("ConnectionFailure")<{
  readonly code: "CONNECTION_FAILED";
}> {}

export class InvalidResponseFailure extends TaggedError("InvalidResponseFailure")<{
  readonly code: "INVALID_RESPONSE";
  readonly status?: number;
}> {}

export class InternalFailure extends TaggedError("InternalFailure")<{
  readonly code: "INTERNAL_ERROR";
}> {}

export type AppError =
  | ValidationFailure
  | UnauthorizedFailure
  | ForbiddenFailure
  | ReverificationRequiredFailure
  | NotFoundFailure
  | RateLimitedFailure
  | UpstreamFailure
  | TimeoutFailure
  | CancelledFailure
  | ConnectionFailure
  | InvalidResponseFailure
  | InternalFailure;

export type AppResult<T, E extends AppError = AppError> = Result<T, E>;

export function isAppError(value: unknown): value is AppError {
  return isTaggedError(value);
}

export { Err, Ok, Result, TaggedError, matchError };
