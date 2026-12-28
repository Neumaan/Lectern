import { expect, test } from "vitest";
import {
  defaultDisplayNameMaxLength,
  defaultPersonalInstructionsMaxLength,
  defaultProductSettings,
  displayNameMaxLengthBounds,
  displayNameMaxLengthFor,
  googleAvatarOrigin,
  personalInstructionsMaxLengthBounds,
  personalInstructionsMaxLengthFor,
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

test("validates personal instructions max length within bounds and keeps it out of public settings", () => {
  expect(defaultPersonalInstructionsMaxLength).toBe(2_000);
  expect(personalInstructionsMaxLengthBounds).toEqual({ min: 200, max: 10_000 });
  expect(personalInstructionsMaxLengthFor(defaultProductSettings)).toBe(2_000);

  for (const valid of [200, 2_000, 10_000]) {
    const parsed = productSettingsSchema.parse({
      ...defaultProductSettings,
      personalInstructionsMaxLength: valid,
    });
    expect(personalInstructionsMaxLengthFor(parsed)).toBe(valid);
    expect(projectPublicSettings(parsed)).toEqual(projectPublicSettings(defaultProductSettings));
  }

  for (const invalid of [199, 10_001, 200.5, "2000", 0, -1]) {
    expect(
      productSettingsSchema.safeParse({
        ...defaultProductSettings,
        personalInstructionsMaxLength: invalid,
      }).success,
    ).toBe(false);
  }
});

test("validates display name max length within bounds and keeps it out of public settings", () => {
  expect(defaultDisplayNameMaxLength).toBe(80);
  expect(displayNameMaxLengthBounds).toEqual({ min: 1, max: 200 });
  expect(displayNameMaxLengthFor(defaultProductSettings)).toBe(80);
  expect(googleAvatarOrigin).toBe("https://lh3.googleusercontent.com");

  for (const valid of [1, 80, 200]) {
    const parsed = productSettingsSchema.parse({
      ...defaultProductSettings,
      displayNameMaxLength: valid,
    });
    expect(displayNameMaxLengthFor(parsed)).toBe(valid);
    expect(projectPublicSettings(parsed)).toEqual(projectPublicSettings(defaultProductSettings));
  }

  for (const invalid of [0, -1, 201, 80.5, "80"]) {
    expect(
      productSettingsSchema.safeParse({
        ...defaultProductSettings,
        displayNameMaxLength: invalid,
      }).success,
    ).toBe(false);
  }
});
