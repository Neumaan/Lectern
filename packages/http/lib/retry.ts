export const DEFAULT_DEADLINE_MS = 8_000;
export const MAX_TOTAL_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 100;
export const MAX_BACKOFF_MS = 2_000;

const transientStatuses = new Set([408, 429, 500, 502, 503, 504]);

export function isTransientStatus(status: number): boolean {
  return transientStatuses.has(status);
}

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
  baseMs?: number;
  maxMs?: number;
};

export function computeRetryDelayMs(options: BackoffOptions): number {
  const base = options.baseMs ?? BASE_BACKOFF_MS;
  const max = options.maxMs ?? MAX_BACKOFF_MS;
  const capped = Math.min(max, base * 2 ** Math.max(0, options.attempt - 1));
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
