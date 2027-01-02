import { expect, test } from "vitest";
import { onboardingChoiceSchema, rememberedChoicesSchema, rememberedPriceSchema } from "../../index.ts";

test("onboardingChoiceSchema accepts valid slug keys and optional intervals", () => {
  expect(onboardingChoiceSchema.parse({})).toEqual({});
  expect(
    onboardingChoiceSchema.parse({
      plan: "starter-pro",
      interval: "annual",
      template: "board-deck-2",
      example: "q1-review",
    }),
  ).toEqual({
    plan: "starter-pro",
    interval: "annual",
    template: "board-deck-2",
    example: "q1-review",
  });
});

test("onboardingChoiceSchema rejects invalid keys and unsupported billing intervals", () => {
  expect(onboardingChoiceSchema.safeParse({ plan: "Starter" }).success).toBe(false);
  expect(onboardingChoiceSchema.safeParse({ plan: "1starter" }).success).toBe(false);
  expect(onboardingChoiceSchema.safeParse({ plan: "a".repeat(65) }).success).toBe(false);
  expect(onboardingChoiceSchema.safeParse({ interval: "quarterly" }).success).toBe(false);
  expect(onboardingChoiceSchema.safeParse({ template: "bad_slug" }).success).toBe(false);
});

test("rememberedPriceSchema requires positive integers and strict object shape", () => {
  expect(rememberedPriceSchema.parse({ usdCents: 1_500, taxIncluded: false, monthlyCredits: 300 })).toEqual({
    usdCents: 1_500,
    taxIncluded: false,
    monthlyCredits: 300,
  });
  expect(rememberedPriceSchema.safeParse({ usdCents: 0, taxIncluded: false, monthlyCredits: 300 }).success).toBe(
    false,
  );
  expect(
    rememberedPriceSchema.safeParse({ usdCents: 1_500, taxIncluded: false, monthlyCredits: -1 }).success,
  ).toBe(false);
  expect(
    rememberedPriceSchema.safeParse({ usdCents: 1_500.5, taxIncluded: false, monthlyCredits: 300 }).success,
  ).toBe(false);
  expect(
    rememberedPriceSchema.safeParse({ usdCents: 1_500, taxIncluded: false, monthlyCredits: 300, extra: 1 })
      .success,
  ).toBe(false);
});

test("rememberedChoicesSchema parses valid payloads and rejects unknown unavailable items", () => {
  const valid = {
    choices: { plan: "starter", interval: "monthly" as const },
    unavailable: ["template" as const],
    expired: false,
    originalPrice: { usdCents: 1_500, taxIncluded: false, monthlyCredits: 300 },
    currentPrice: { usdCents: 2_000, taxIncluded: true, monthlyCredits: 400 },
  };
  expect(rememberedChoicesSchema.parse(valid)).toEqual(valid);
  expect(rememberedChoicesSchema.safeParse({ ...valid, unavailable: ["coupon"] }).success).toBe(false);
  expect(rememberedChoicesSchema.safeParse({ ...valid, extra: "nope" }).success).toBe(false);
});
