import { expect, test } from "vitest";
import {
  defaultLocalization,
  formatCurrency,
  formatDateTime,
  formatNumber,
  mergeLocalization,
  projectPublicLocalization,
  publicLocalizationPath,
  publicLocalizationSchema,
} from "../../index.ts";

test("validates localization defaults, overrides, and invalid tags", () => {
  expect(publicLocalizationPath).toBe("/public/localization");
  expect(defaultLocalization).toEqual({
    locale: "en-US",
    direction: "ltr",
    currency: "USD",
    timeZone: "UTC",
    defaultArtifactLanguage: "en-US",
    dateStyle: "medium",
    timeStyle: "short",
  });
  expect(mergeLocalization({ locale: "ar", direction: "rtl", currency: "EUR" })).toEqual({
    locale: "ar",
    direction: "rtl",
    currency: "EUR",
    timeZone: "UTC",
    defaultArtifactLanguage: "en-US",
    dateStyle: "medium",
    timeStyle: "short",
  });
  expect(
    projectPublicLocalization({
      appName: "Studio",
      artifactTypes: [{ key: "slides", label: "Slides", available: true }],
      localization: { direction: "rtl", timeZone: "Asia/Tokyo" },
    }),
  ).toEqual({
    locale: "en-US",
    direction: "rtl",
    currency: "USD",
    timeZone: "Asia/Tokyo",
    defaultArtifactLanguage: "en-US",
    dateStyle: "medium",
    timeStyle: "short",
  });
  expect(() => publicLocalizationSchema.parse({ ...defaultLocalization, locale: "bad_locale!" })).toThrow();
  expect(() => publicLocalizationSchema.parse({ ...defaultLocalization, currency: "ZZZ" })).toThrow();
  expect(() => publicLocalizationSchema.parse({ ...defaultLocalization, timeZone: "Mars/Olympus" })).toThrow();
});

test("formats numbers, minor-unit currencies, and dates using localization policy", () => {
  expect(formatNumber(12345.5, defaultLocalization)).toBe("12,345.5");
  expect(formatCurrency(1299, defaultLocalization)).toBe("$12.99");
  expect(formatCurrency(500, { ...defaultLocalization, locale: "ja-JP", currency: "JPY" })).toBe("￥500");
  expect(() => formatCurrency(12.5, defaultLocalization)).toThrow(RangeError);
  const formatted = formatDateTime("2026-12-23T12:30:00.000Z", defaultLocalization);
  expect(formatted).toContain("2026");
  expect(formatted).toContain("12:30");
});
