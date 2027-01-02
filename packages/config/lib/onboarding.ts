import { z } from "zod";

export const onboardingPolicySchema = z.strictObject({
  briefLifetimeMs: z.number().int().min(60_000).max(2_592_000_000),
  briefMaxLength: z.number().int().min(1).max(100_000),
  briefSaveIntervalMs: z.number().int().min(3_000).max(60_000),
});
export const onboardingOverridesSchema = onboardingPolicySchema.partial();
export type OnboardingPolicy = z.infer<typeof onboardingPolicySchema>;
export const defaultOnboardingPolicy: OnboardingPolicy = {
  briefLifetimeMs: 604_800_000,
  briefMaxLength: 20_000,
  briefSaveIntervalMs: 3_000,
};

export function onboardingPolicyFor(settings: {
  readonly onboarding?: z.infer<typeof onboardingOverridesSchema> | undefined;
}): OnboardingPolicy {
  return onboardingPolicySchema.parse({ ...defaultOnboardingPolicy, ...settings.onboarding });
}
