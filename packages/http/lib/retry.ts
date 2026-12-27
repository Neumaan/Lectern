/** The outbound-call budget of one process. The composition root passes the `http` limits of `@acme/config`. */
export type HttpBudget = {
  readonly deadlineMs: number;
  readonly maxAttempts: number;
  readonly baseBackoffMs: number;
  readonly maxBackoffMs: number;
};

/** One attempt never backs off, so it needs only a deadline. */
export type SingleAttemptBudget = {
  readonly deadlineMs: number;
  readonly maxAttempts: 1;
  readonly baseBackoffMs?: undefined;
  readonly maxBackoffMs?: undefined;
};

/** What every call states: a deadline, and either one attempt or a retry budget with its backoff. */
export type CallBudget = SingleAttemptBudget | HttpBudget;

/** A provider's own deadline and attempts narrow the process budget and never widen it. */
export function narrowBudget(
  process: HttpBudget,
  provider: { readonly deadlineMs: number; readonly maxAttempts: number },
): HttpBudget {
  return {
    ...process,
    deadlineMs: Math.min(process.deadlineMs, provider.deadlineMs),
    maxAttempts: Math.min(process.maxAttempts, provider.maxAttempts),
  };
}

const transientStatuses = new Set([408, 429, 500, 502, 503, 504]);

export function isTransientStatus(status: number): boolean {
  return transientStatuses.has(status);
}

/**
 * Reviewed invariant: only GET retries. A failed PUT, POST or DELETE may already have taken effect (a
 * conditional write, a minted session token), so it gets one attempt whatever budget the caller passes.
 */
export function canRetryMethod(method: string): boolean {
  return method.toUpperCase() === "GET";
}

export function parseRetryAfterMs(header: string | null, nowMs: number): number | undefined {
  if (header === null) return undefined;
  const trimmed = header.trim();
  if (/^\d+$/u.test(trimmed)) {
    return Number(trimmed) * 1_000;
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, timestamp - nowMs);
}

export type BackoffOptions = {
  attempt: number;
  random?: () => number;
  retryAfterMs?: number;
  baseMs: number;
  maxMs: number;
};

export function computeRetryDelayMs(options: BackoffOptions): number {
  const capped = Math.min(options.maxMs, options.baseMs * 2 ** Math.max(0, options.attempt - 1));
  const sample = (options.random ?? Math.random)();
  const clamped = Math.min(1, Math.max(0, sample));
  const jittered = Math.round(capped * (0.5 + clamped * 0.5));
  if (options.retryAfterMs !== undefined) {
    return Math.max(jittered, options.retryAfterMs);
  }
  return jittered;
}

export function hasBudgetForDelay(remainingMs: number, delayMs: number): boolean {
  return remainingMs > delayMs && delayMs >= 0;
}
