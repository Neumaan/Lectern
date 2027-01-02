import { setTimeout as sleep } from "node:timers/promises";
import { UpstreamFailure } from "@acme/errors";
import { computeRetryDelayMs, hasBudgetForDelay, safeFetch, type HttpBudget, type HttpError } from "@acme/http";
import type { z } from "zod";

export type DodoSettings = HttpBudget & {
  apiBaseUrl: string;
  apiKey: string;
  /** Where Dodo hosts its payment pages. A checkout address anywhere else is refused. */
  checkoutOrigin: string;
  /** Told of every failed call by code and HTTP status only, so the caller can log it. */
  onFailure?: (failure: { code: HttpError["code"]; status?: number | undefined }) => void;
};

type DodoCall<T> = { path: `/${string}`; schema: Pick<z.ZodType<T>, "safeParse">; signal?: AbortSignal };
/** A change with the stored key that stops Dodo from running a repeated request twice. */
type DodoChange<T> = DodoCall<T> & { method: "POST" | "PUT" | "PATCH"; json: unknown; idempotencyKey: string };
type DodoRequest<T> = (DodoCall<T> & { method?: "GET" }) | DodoChange<T>;

/** How long a stored key is safe to send again: Dodo keeps it for 24 hours, less an hour for clocks and delays. */
const keyLifetimeMs = 23 * 3_600_000;

/** Whether Dodo still remembers a key first sent at `sentAt`. */
export const isKeyKept = (sentAt: Date, now: Date) => now.getTime() - sentAt.getTime() < keyLifetimeMs;

const isRunning = (error: HttpError) =>
  error.code === "UPSTREAM_ERROR" && error.providerCode === "IDEMPOTENCY_KEY_IN_PROGRESS";

/**
 * Whether Dodo gives this answer to every repeat of the key, so that only a new key can succeed. It keeps a `500`,
 * unlike the other temporary statuses.
 */
function isKeySpent(error: HttpError): boolean {
  if (error.code === "INVALID_RESPONSE") return true;
  if (error.code !== "UPSTREAM_ERROR" || isRunning(error)) return false;
  return error.status === 500 || !error.retryable;
}

function send<T>(settings: DodoSettings, request: DodoRequest<T>, deadlineMs: number) {
  const { apiBaseUrl, apiKey, maxAttempts, baseBackoffMs, maxBackoffMs } = settings;
  const { path, schema, signal, ...call } = request;
  const change = "json" in call ? call : undefined;
  return safeFetch(`${apiBaseUrl}${path}`, {
    deadlineMs,
    maxAttempts,
    baseBackoffMs,
    maxBackoffMs,
    method: call.method ?? "GET",
    schema,
    headers: {
      authorization: `Bearer ${apiKey}`,
      ...(change && { "idempotency-key": change.idempotencyKey }),
    },
    ...(change && { json: change.json }),
    ...(signal && { signal }),
  });
}

/**
 * Every call to Dodo. It answers the parsed body or a typed failure, and only reads are retried. While the first
 * request with a key still runs, a repeat waits for its answer within the deadline.
 * Source: https://docs.dodopayments.com/api-reference/idempotency.md
 */
export async function requestDodo<T>(settings: DodoSettings, request: DodoRequest<T>) {
  const { deadlineMs, baseBackoffMs: baseMs, maxBackoffMs: maxMs, onFailure } = settings;
  const deadlineAt = Date.now() + deadlineMs;
  let result = await send(settings, request, deadlineMs);
  for (let attempt = 1; result.isErr() && isRunning(result.error); attempt += 1) {
    const delayMs = computeRetryDelayMs({ attempt, baseMs, maxMs });
    if (!hasBudgetForDelay(deadlineAt - Date.now(), delayMs)) break;
    await sleep(delayMs);
    result = await send(settings, request, Math.max(1, deadlineAt - Date.now()));
  }
  if (result.isErr()) {
    const { error } = result;
    onFailure?.({ code: error.code, status: "status" in error ? error.status : undefined });
  }
  return result;
}

const unavailable = () => new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });

/** A read's body. Any failure is Dodo being unavailable. */
export async function readDodo<T>(settings: DodoSettings, request: DodoCall<T>): Promise<T> {
  const result = await requestDodo(settings, request);
  if (result.isErr()) throw unavailable();
  return result.value;
}

/** A change's body, or `undefined` once its key is spent. A failure that the same key can still get past throws. */
export async function changeDodo<T>(settings: DodoSettings, change: DodoChange<T>): Promise<T | undefined> {
  const result = await requestDodo(settings, change);
  if (result.isOk()) return result.value;
  if (isKeySpent(result.error)) return undefined;
  throw unavailable();
}
