import { RateLimitedFailure, UpstreamFailure } from "@acme/errors";
import type { HTTPError } from "ky";
import { isTransientStatus, parseRetryAfterMs } from "./retry.ts";

/** The machine-readable `code` of a JSON error body. Anything else in the body may be private, so it is dropped. */
function readProviderCode({ data }: HTTPError): string | undefined {
  const code: unknown = typeof data === "object" && data !== null ? Reflect.get(data, "code") : undefined;
  return typeof code === "string" && /^[A-Z][A-Z_]{0,63}$/u.test(code) ? code : undefined;
}

/** The failure an error status stands for, and whether a repeated read may succeed. */
export function mapHttpError(error: HTTPError, nowMs: number) {
  const status = error.response.status;
  const retryAfterMs = parseRetryAfterMs(error.response.headers.get("retry-after"), nowMs);
  const extra = retryAfterMs === undefined ? {} : { retryAfterMs };
  if (status === 429) {
    return { failure: new RateLimitedFailure({ code: "RATE_LIMITED", ...extra }), retryable: true, ...extra };
  }
  const retryable = isTransientStatus(status);
  const providerCode = readProviderCode(error);
  const details = { status, retryable, ...(providerCode !== undefined && { providerCode }) };
  return { failure: new UpstreamFailure({ code: "UPSTREAM_ERROR", ...details }), retryable, ...extra };
}
