import { z } from "zod";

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

export function rateLimitsFor(settings: { rateLimits?: RateLimitOverrides | undefined }): RateLimits {
  return {
    sessionExchangePerMinute:
      settings.rateLimits?.sessionExchangePerMinute ?? defaultRateLimits.sessionExchangePerMinute,
    sessionExchangePerHour:
      settings.rateLimits?.sessionExchangePerHour ?? defaultRateLimits.sessionExchangePerHour,
    signedInPerMinute: settings.rateLimits?.signedInPerMinute ?? defaultRateLimits.signedInPerMinute,
    accountWritesPerMinute:
      settings.rateLimits?.accountWritesPerMinute ?? defaultRateLimits.accountWritesPerMinute,
    staffCommandsPerMinute:
      settings.rateLimits?.staffCommandsPerMinute ?? defaultRateLimits.staffCommandsPerMinute,
  };
}
