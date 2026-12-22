import { expect, test } from "vitest";
import {
  DEFAULT_DEADLINE_MS,
  MAX_TOTAL_ATTEMPTS,
  canRetryMethod,
  computeRetryDelayMs,
  hasBudgetForDelay,
  isTransientStatus,
  parseRetryAfterMs,
} from "../../index.ts";

test("enforces 8 second deadline, 5 total attempts, and GET-only retries", () => {
  expect(DEFAULT_DEADLINE_MS).toBe(8_000);
  expect(MAX_TOTAL_ATTEMPTS).toBe(5);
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

test("computes deterministic jittered backoff across attempts", () => {
  expect(computeRetryDelayMs({ attempt: 1, random: () => 0 })).toBe(50);
  expect(computeRetryDelayMs({ attempt: 1, random: () => 1 })).toBe(100);
  expect(computeRetryDelayMs({ attempt: 2, random: () => 1 })).toBe(200);
  expect(computeRetryDelayMs({ attempt: 3, random: () => 0 })).toBe(200);
  expect(computeRetryDelayMs({ attempt: 0, random: () => 1 })).toBe(100);
  expect(computeRetryDelayMs({ attempt: 2, random: () => 1, retryAfterMs: 1_500 })).toBe(1_500);
});

test("applies base and max backoff overrides and deadline budget boundaries", () => {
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
