import { tenantIdSchema } from "@acme/ids";
import { z } from "zod";

export const keptActionSchema = z.enum(["view", "delete", "revoke"]);

export type EnvRecord = Readonly<Record<string, string | undefined>>;

export function parseOperationsTenantEnv(env: EnvRecord) {
  const tenant = tenantIdSchema.optional().safeParse(env["OPERATIONS_TENANT_ID"]);
  if (!tenant.success) throw new Error("Invalid OPERATIONS_TENANT_ID. Supply a valid tenant ID.");
  return tenant.data;
}

const requests = (max: number) => z.number().int().min(1).max(max);

const rateLimitsSchema = z.strictObject({
  sessionExchangePerMinute: requests(100),
  sessionExchangePerHour: requests(600),
  signedInPerMinute: requests(1200),
  accountWritesPerMinute: requests(300),
  staffCommandsPerMinute: requests(200),
});

export const rateLimitOverridesSchema = rateLimitsSchema.partial();

type RateLimits = z.infer<typeof rateLimitsSchema>;
type RateLimitOverrides = z.infer<typeof rateLimitOverridesSchema>;

const defaultRateLimits: Readonly<RateLimits> = rateLimitsSchema.parse({
  sessionExchangePerMinute: 10,
  sessionExchangePerHour: 60,
  signedInPerMinute: 120,
  accountWritesPerMinute: 30,
  staffCommandsPerMinute: 20,
});

const pickRateLimit = <K extends keyof RateLimits>(overrides: RateLimitOverrides, key: K): RateLimits[K] =>
  overrides[key] ?? defaultRateLimits[key];

export function rateLimitsFor(settings: { rateLimits?: RateLimitOverrides | undefined }): RateLimits {
  const overrides = settings.rateLimits ?? {};
  return {
    sessionExchangePerMinute: pickRateLimit(overrides, "sessionExchangePerMinute"),
    sessionExchangePerHour: pickRateLimit(overrides, "sessionExchangePerHour"),
    signedInPerMinute: pickRateLimit(overrides, "signedInPerMinute"),
    accountWritesPerMinute: pickRateLimit(overrides, "accountWritesPerMinute"),
    staffCommandsPerMinute: pickRateLimit(overrides, "staffCommandsPerMinute"),
  };
}

export const personalInstructionsMaxLengthBounds = { min: 200, max: 10_000 } as const;
export const defaultPersonalInstructionsMaxLength = 2_000;
export const personalInstructionsMaxLengthSchema = z
  .number()
  .int()
  .min(personalInstructionsMaxLengthBounds.min)
  .max(personalInstructionsMaxLengthBounds.max);

export function personalInstructionsMaxLengthFor(settings: {
  personalInstructionsMaxLength?: number | undefined;
}): number {
  return settings.personalInstructionsMaxLength ?? defaultPersonalInstructionsMaxLength;
}

export const displayNameMaxLengthBounds = { min: 1, max: 200 } as const;
export const defaultDisplayNameMaxLength = 80;
export const displayNameMaxLengthSchema = z
  .number()
  .int()
  .min(displayNameMaxLengthBounds.min)
  .max(displayNameMaxLengthBounds.max);

export function displayNameMaxLengthFor(settings: { displayNameMaxLength?: number | undefined }): number {
  return settings.displayNameMaxLength ?? defaultDisplayNameMaxLength;
}

export const googleAvatarOrigin = "https://lh3.googleusercontent.com";
