import { expect, test } from "vitest";
import {
  defaultOnboardingPolicy,
  onboardingOverridesSchema,
  onboardingPolicyFor,
  onboardingPolicySchema,
} from "../../index.ts";

test("defaultOnboardingPolicy matches schema and documented defaults", () => {
  expect(onboardingPolicySchema.parse(defaultOnboardingPolicy)).toEqual({
    briefLifetimeMs: 604_800_000,
    briefMaxLength: 20_000,
    briefSaveIntervalMs: 3_000,
  });
});

test("onboardingPolicyFor merges partial overrides and falls back when onboarding is omitted", () => {
  expect(onboardingPolicyFor({})).toEqual(defaultOnboardingPolicy);
  expect(onboardingPolicyFor({ onboarding: { briefMaxLength: 5_000 } })).toEqual({
    briefLifetimeMs: 604_800_000,
    briefMaxLength: 5_000,
    briefSaveIntervalMs: 3_000,
  });
});

test("onboardingPolicySchema enforces integer bounds and rejects unknown keys", () => {
  expect(
    onboardingPolicySchema.parse({ briefLifetimeMs: 60_000, briefMaxLength: 1, briefSaveIntervalMs: 3_000 }),
  ).toEqual({
    briefLifetimeMs: 60_000,
    briefMaxLength: 1,
    briefSaveIntervalMs: 3_000,
  });
  expect(
    onboardingPolicySchema.parse({
      briefLifetimeMs: 2_592_000_000,
      briefMaxLength: 100_000,
      briefSaveIntervalMs: 60_000,
    }),
  ).toEqual({
    briefLifetimeMs: 2_592_000_000,
    briefMaxLength: 100_000,
    briefSaveIntervalMs: 60_000,
  });
  expect(onboardingOverridesSchema.safeParse({ briefLifetimeMs: 59_999 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefLifetimeMs: 2_592_000_001 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefMaxLength: 0 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefMaxLength: 100_001 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefSaveIntervalMs: 2_999 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefSaveIntervalMs: 60_001 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ briefMaxLength: 10.5 }).success).toBe(false);
  expect(onboardingOverridesSchema.safeParse({ unknown: 1 }).success).toBe(false);
});
