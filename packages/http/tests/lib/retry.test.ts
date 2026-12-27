import { expect, test } from "vitest";
import {
  canRetryMethod,
  computeRetryDelayMs,
  hasBudgetForDelay,
  isTransientStatus,
  narrowBudget,
  parseRetryAfterMs,
} from "../../index.ts";

test("retries only GET, because other methods may have taken effect before they failed", () => {
  expect(canRetryMethod("GET")).toBe(true);
  expect(canRetryMethod("get")).toBe(true);
  expect(canRetryMethod("POST")).toBe(false);
  expect(canRetryMethod("DELETE")).toBe(false);
});

test("classifies transient statuses and parses Retry-After seconds or dates", () => {
  expect(isTransientStatus(429)).toBe(true);
  expect(isTransientStatus(503)).toBe(true);
  expect(isTransientStatus(404)).toBe(false);
  expect(parseRetryAfterMs("2", 1_000)).toBe(2_000);
  const future = new Date(5_000).toUTCString();
  expect(parseRetryAfterMs(future, 1_000)).toBe(4_000);
  expect(parseRetryAfterMs("invalid", 1_000)).toBeUndefined();
});

test("computes deterministic jittered backoff from the injected base and ceiling", () => {
  const backoff = { baseMs: 100, maxMs: 2_000 };
  expect(computeRetryDelayMs({ ...backoff, attempt: 1, random: () => 0 })).toBe(50);
  expect(computeRetryDelayMs({ ...backoff, attempt: 1, random: () => 1 })).toBe(100);
  expect(computeRetryDelayMs({ ...backoff, attempt: 2, random: () => 1 })).toBe(200);
  expect(computeRetryDelayMs({ ...backoff, attempt: 3, random: () => 0 })).toBe(200);
  expect(computeRetryDelayMs({ ...backoff, attempt: 0, random: () => 1 })).toBe(100);
  expect(computeRetryDelayMs({ ...backoff, attempt: 2, random: () => 1, retryAfterMs: 1_500 })).toBe(1_500);
});

test("lets a provider narrow the process budget but never widen it", () => {
  const process = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 100, maxBackoffMs: 2_000 };
  expect(narrowBudget(process, { deadlineMs: 1_500, maxAttempts: 2 })).toEqual({
    deadlineMs: 1_500,
    maxAttempts: 2,
    baseBackoffMs: 100,
    maxBackoffMs: 2_000,
  });
  expect(narrowBudget(process, { deadlineMs: 20_000, maxAttempts: 9 })).toEqual(process);
});

test("applies base and max backoff and deadline budget boundaries", () => {
  expect(computeRetryDelayMs({ attempt: 2, random: () => 1, baseMs: 1_000, maxMs: 1_500 })).toBe(1_500);
  expect(hasBudgetForDelay(1_000, 999)).toBe(true);
  expect(hasBudgetForDelay(1_000, 1_000)).toBe(false);
  expect(hasBudgetForDelay(1_000, 0)).toBe(true);
  expect(hasBudgetForDelay(1_000, -1)).toBe(false);
});

test("trims Retry-After values and rejects partially numeric or missing values", () => {
  expect(parseRetryAfterMs(" 15 ", 0)).toBe(15_000);
  expect(parseRetryAfterMs("10", 0)).toBe(10_000);
  expect(parseRetryAfterMs("x2", 0)).toBeUndefined();
  expect(parseRetryAfterMs("2x", 0)).toBeUndefined();
  expect(parseRetryAfterMs(null, 0)).toBeUndefined();
  const past = new Date(500).toUTCString();
  expect(parseRetryAfterMs(past, 2_000)).toBe(0);
});
