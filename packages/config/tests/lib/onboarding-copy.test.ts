import { expect, test } from "vitest";
import { defaultOnboardingCopy, onboardingCopyOverridesSchema, onboardingCopySchema } from "../../index.ts";

test("defaultOnboardingCopy parses cleanly with expected headings and labels", () => {
  const parsed = onboardingCopySchema.parse(defaultOnboardingCopy);
  expect(parsed.firstPlanHeading).toBe("Choose your first plan");
  expect(parsed.checkoutLabel).toBe("Continue to checkout");
  expect(parsed.continueBriefLabel).toBe("Continue your brief");
  expect(parsed.choicesErrorMessage).toBe("Your remembered choices could not be loaded. Retry before continuing.");
});

test("onboardingCopyOverridesSchema allows partial valid strings at label and message bounds", () => {
  const valid = {
    firstPlanHeading: "a".repeat(120),
    expiredMessage: "b".repeat(400),
  };
  expect(onboardingCopyOverridesSchema.parse(valid)).toEqual(valid);
  expect(onboardingCopyOverridesSchema.parse({})).toEqual({});
});

test("onboardingCopyOverridesSchema rejects overlong, blank, markup, and unknown keys", () => {
  expect(onboardingCopyOverridesSchema.safeParse({ firstPlanHeading: "a".repeat(121) }).success).toBe(false);
  expect(onboardingCopyOverridesSchema.safeParse({ expiredMessage: "b".repeat(401) }).success).toBe(false);
  expect(onboardingCopyOverridesSchema.safeParse({ intervalLabel: "  " }).success).toBe(false);
  expect(onboardingCopyOverridesSchema.safeParse({ createLabel: "<button>Go</button>" }).success).toBe(false);
  expect(onboardingCopyOverridesSchema.safeParse({ extraField: "nope" }).success).toBe(false);
});
