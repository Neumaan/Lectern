import {
  CancelledFailure,
  ConnectionFailure,
  InvalidResponseFailure,
  type RateLimitedFailure,
  Result,
  TimeoutFailure,
  type UpstreamFailure,
  ValidationFailure,
  type AppResult,
} from "@acme/errors";
import ky, { HTTPError, TimeoutError } from "ky";
import type { z } from "zod";
import { mapHttpError } from "./http-error.ts";
import { canRetryMethod, computeRetryDelayMs, hasBudgetForDelay, type CallBudget } from "./retry.ts";

export type HttpError =
  | CancelledFailure
  | ConnectionFailure
  | InvalidResponseFailure
  | RateLimitedFailure
  | TimeoutFailure
  | UpstreamFailure
  | ValidationFailure;

export type SafeFetchBaseOptions = CallBudget & {
  method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  includeCredentials?: true;
  headers?: Readonly<Record<string, string>>;
  json?: unknown;
  body?: Uint8Array<ArrayBuffer>;
  signal?: AbortSignal;
  now?: () => number;
  random?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

export type SafeFetchJsonOptions<T> = SafeFetchBaseOptions & {
  schema: Pick<z.ZodType<T>, "safeParse">;
  empty?: false;
  raw?: false;
  stream?: false;
};
export type SafeFetchEmptyOptions = SafeFetchBaseOptions & {
  empty: true;
  schema?: undefined;
  raw?: false;
  stream?: false;
};
/** `observe` returns every status, including redirects, as received instead of following or failing. */
type ObserveOption = { observe?: true; empty?: undefined; schema?: undefined };
export type SafeFetchRawOptions = SafeFetchBaseOptions & ObserveOption & { raw: true; stream?: false };
export type SafeFetchStreamOptions = SafeFetchBaseOptions & ObserveOption & { stream: true; raw?: undefined };
export type SafeFetchOptions<T> =
  | SafeFetchJsonOptions<T>
  | SafeFetchEmptyOptions
  | SafeFetchRawOptions
  | SafeFetchStreamOptions;
export type RawResponse = { status: number; headers: Headers; bytes: Uint8Array };
export type StreamResponse = { status: number; headers: Headers; body: ReadableStream<Uint8Array> | null };
type SafeResult<T> = AppResult<T | RawResponse | StreamResponse | undefined, HttpError>;
const cancelledErr = () => Result.err(new CancelledFailure({ code: "CANCELLED" }));
const timeoutErr = (deadlineMs: number) => Result.err(new TimeoutFailure({ code: "TIMEOUT", deadlineMs }));
const invalidErr = (status: number) =>
  Result.err(new InvalidResponseFailure({ code: "INVALID_RESPONSE", status }));

type RetryState<T> = {
  method: string;
  deadlineMs: number;
  deadlineAt: number;
  maxAttempts: number;
  backoff: { baseMs: number; maxMs: number } | undefined;
  now: () => number;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  options: SafeFetchOptions<T>;
};

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason instanceof Error ? signal.reason : new DOMException("Aborted", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException || error instanceof Error ? error.name === "AbortError" : false;
}

function mapFailure(
  error: unknown,
  deadlineMs: number,
  nowMs: number,
  flags: { callerAborted: boolean; deadlineAborted: boolean },
): { failure: HttpError; retryable: boolean; retryAfterMs?: number } {
  if (!flags.callerAborted && (flags.deadlineAborted || error instanceof TimeoutError)) {
    return { failure: new TimeoutFailure({ code: "TIMEOUT", deadlineMs }), retryable: false };
  }
  if (flags.callerAborted || isAbortError(error)) {
    return { failure: new CancelledFailure({ code: "CANCELLED" }), retryable: false };
  }
  if (error instanceof HTTPError) return mapHttpError(error, nowMs);
  return { failure: new ConnectionFailure({ code: "CONNECTION_FAILED" }), retryable: true };
}

async function raceDeadline<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new DOMException("Deadline exceeded", "TimeoutError");
  let onAbort = () => {};
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(new DOMException("Deadline exceeded", "TimeoutError"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function parseResponse<T>(
  response: Response,
  options: SafeFetchOptions<T>,
  deadlineSignal: AbortSignal,
): Promise<SafeResult<T>> {
  if (options.stream === true) {
    return Result.ok({ status: response.status, headers: response.headers, body: response.body });
  }
  if (options.raw === true) {
    const bytes = new Uint8Array(await raceDeadline(response.arrayBuffer(), deadlineSignal));
    return Result.ok({ status: response.status, headers: response.headers, bytes });
  }
  if (options.empty === true) {
    return response.status === 204 ? Result.ok(undefined) : invalidErr(response.status);
  }
  let body: unknown;
  try {
    body = await raceDeadline(response.json(), deadlineSignal);
  } catch (error) {
    if (deadlineSignal.aborted) throw error;
    return invalidErr(response.status);
  }
  const parsed = options.schema.safeParse(body);
  return parsed.success ? Result.ok(parsed.data) : invalidErr(response.status);
}

function buildRequestOptions<T>(state: RetryState<T>, remainingMs: number, attemptSignal: AbortSignal) {
  return {
    method: state.method,
    ...(state.options.includeCredentials ? { credentials: "include" as const, redirect: "error" as const } : {}),
    timeout: Math.max(1, Math.floor(remainingMs)),
    retry: 0,
    signal: attemptSignal,
    ...(state.options.headers === undefined ? {} : { headers: state.options.headers }),
    ...(state.options.json === undefined ? {} : { json: state.options.json }),
    ...(state.options.body === undefined ? {} : { body: state.options.body }),
    ...((state.options.raw === true || state.options.stream === true) && state.options.observe === true
      ? { redirect: "manual" as const, throwHttpErrors: false }
      : {}),
  };
}

function createRetryState<T>(options: SafeFetchOptions<T>): RetryState<T> {
  const method = options.method ?? "GET";
  const { deadlineMs, baseBackoffMs, maxBackoffMs } = options;
  const backoff =
    canRetryMethod(method) && baseBackoffMs !== undefined && maxBackoffMs !== undefined
      ? { baseMs: baseBackoffMs, maxMs: maxBackoffMs }
      : undefined;
  const now = options.now ?? Date.now;
  return {
    method,
    deadlineMs,
    deadlineAt: now() + deadlineMs,
    maxAttempts: options.maxAttempts,
    backoff,
    now,
    sleep: options.sleep ?? defaultSleep,
    options,
  };
}

function mapSleepAbort(callerSignal: AbortSignal | undefined, timeoutSignal: AbortSignal, deadlineMs: number) {
  return callerSignal?.aborted !== true && timeoutSignal.aborted ? timeoutErr(deadlineMs) : cancelledErr();
}

async function handleFailure<T>(
  error: unknown,
  attempt: number,
  state: RetryState<T>,
  timeoutController: AbortController,
): Promise<SafeResult<T> | undefined> {
  const callerSignal = state.options.signal;
  const mapped = mapFailure(error, state.deadlineMs, state.now(), {
    callerAborted: callerSignal?.aborted === true,
    deadlineAborted: timeoutController.signal.aborted,
  });
  // Without backoff (a single-attempt budget or a method that never retries) the first failure is final.
  if (!mapped.retryable || attempt >= state.maxAttempts || state.backoff === undefined) {
    return Result.err(mapped.failure);
  }
  const delayMs = computeRetryDelayMs({
    ...state.backoff,
    attempt,
    ...(state.options.random === undefined ? {} : { random: state.options.random }),
    ...(mapped.retryAfterMs === undefined ? {} : { retryAfterMs: mapped.retryAfterMs }),
  });
  if (!hasBudgetForDelay(state.deadlineAt - state.now(), delayMs)) return Result.err(mapped.failure);
  try {
    await state.sleep(delayMs, callerSignal ?? timeoutController.signal);
  } catch {
    return mapSleepAbort(callerSignal, timeoutController.signal, state.deadlineMs);
  }
  return undefined;
}

async function runAttempt<T>(
  url: string,
  attempt: number,
  state: RetryState<T>,
): Promise<SafeResult<T> | undefined> {
  const callerSignal = state.options.signal;
  if (callerSignal?.aborted) return cancelledErr();
  const remainingMs = state.deadlineAt - state.now();
  if (remainingMs <= 0) return timeoutErr(state.deadlineMs);
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), Math.max(1, Math.floor(remainingMs)));
  const signal = callerSignal
    ? AbortSignal.any([callerSignal, timeoutController.signal])
    : timeoutController.signal;
  try {
    const response = await ky(url, buildRequestOptions(state, remainingMs, signal));
    return await parseResponse(response, state.options, timeoutController.signal);
  } catch (error) {
    return await handleFailure(error, attempt, state, timeoutController);
  } finally {
    clearTimeout(timer);
  }
}

/** Rejects missing or invalid budget fields before they become NaN inside an untyped caller. */
function invalidBudgetFields({ deadlineMs, maxAttempts }: CallBudget): string[] {
  return [
    ...(Number.isFinite(deadlineMs) && deadlineMs > 0 ? [] : ["deadlineMs"]),
    ...(Number.isSafeInteger(maxAttempts) && maxAttempts > 0 ? [] : ["maxAttempts"]),
  ];
}

// Source: https://github.com/sindresorhus/ky#options
export async function safeFetch(
  url: string,
  options: SafeFetchEmptyOptions,
): Promise<AppResult<undefined, HttpError>>;
export async function safeFetch(
  url: string,
  options: SafeFetchStreamOptions,
): Promise<AppResult<StreamResponse, HttpError>>;
export async function safeFetch(
  url: string,
  options: SafeFetchRawOptions,
): Promise<AppResult<RawResponse, HttpError>>;
export async function safeFetch<T>(
  url: string,
  options: SafeFetchJsonOptions<T>,
): Promise<AppResult<T, HttpError>>;
export async function safeFetch<T>(url: string, options: SafeFetchOptions<T>): Promise<SafeResult<T>> {
  const fields = invalidBudgetFields(options);
  if (fields.length > 0) return Result.err(new ValidationFailure({ code: "VALIDATION_ERROR", fields }));
  const state = createRetryState(options);
  for (let attempt = 1; attempt <= state.maxAttempts; attempt += 1) {
    const outcome = await runAttempt(url, attempt, state);
    if (outcome !== undefined) return outcome;
  }
  return timeoutErr(state.deadlineMs);
}
