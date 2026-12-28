import { expect, test } from "vitest";
import {
  defaultProductSettings,
  productSettingsSchema,
  projectPublicSettings,
  rateLimitsFor,
} from "../../index.ts";

test("uses the agreed limits with an existing published settings version", () => {
  expect(rateLimitsFor(defaultProductSettings)).toEqual({
    sessionExchangePerMinute: 10,
    sessionExchangePerHour: 60,
    signedInPerMinute: 120,
    accountWritesPerMinute: 30,
    staffCommandsPerMinute: 20,
  });
});

test("applies published rate limits without exposing them through the public projection", () => {
  const settings = productSettingsSchema.parse({
    ...defaultProductSettings,
    rateLimits: { sessionExchangePerMinute: 5, accountWritesPerMinute: 15 },
  });

  expect(rateLimitsFor(settings)).toMatchObject({
    sessionExchangePerMinute: 5,
    signedInPerMinute: 120,
    accountWritesPerMinute: 15,
  });
  expect(projectPublicSettings(settings)).toEqual(projectPublicSettings(defaultProductSettings));
});

test.each([
  { sessionExchangePerMinute: 0 },
  { sessionExchangePerHour: 601 },
  { signedInPerMinute: 1201 },
  { accountWritesPerMinute: 1.5 },
  { staffCommandsPerMinute: "20" },
  { guestSharesPerMinute: 120 },
])("rejects invalid rate-limit overrides %j", (rateLimits) => {
  expect(productSettingsSchema.safeParse({ ...defaultProductSettings, rateLimits }).success).toBe(false);
});
