import { expect, test } from "vitest";
import {
  deckLanguageOverridesSchema,
  deckLanguagesFor,
  defaultDeckLanguages,
  defaultLocalization,
  defaultProductSettings,
  formatCalendarDate,
  formatCurrency,
  formatDateTime,
  formatNumber,
  isOfferedDeckLanguage,
  mergeLocalization,
  productSettingsSchema,
  projectPublicLocalization,
  projectPublicSettings,
  publicLocalizationPath,
  publicLocalizationSchema,
  resolveDeckLanguage,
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

test("formats a calendar day with the configured locale and date style, in any time zone", () => {
  const day = { year: 2026, month: 12, day: 27 };
  expect(formatCalendarDate(day, defaultLocalization)).toBe("Dec 27, 2026");
  expect(formatCalendarDate(day, mergeLocalization({ locale: "de-DE", dateStyle: "short" }))).toBe("27.12.26");
  expect(formatCalendarDate(day, mergeLocalization({ dateStyle: "full", timeZone: "Pacific/Kiritimati" }))).toBe(
    "Sunday, December 27, 2026",
  );
  expect(formatCalendarDate(day, mergeLocalization({ timeZone: "Pacific/Pago_Pago" }))).toBe("Dec 27, 2026");
});

test("validates offered deck languages, fallback membership and browser resolution", () => {
  expect(defaultDeckLanguages).toEqual({ offered: ["en-US"], fallback: "en-US" });
  expect(deckLanguagesFor(defaultProductSettings)).toEqual({ offered: ["en-US"], fallback: "en-US" });
  const parsed = productSettingsSchema.parse({
    ...defaultProductSettings,
    deckLanguages: { offered: ["en-US"], fallback: "en-US" },
  });
  expect(deckLanguagesFor(parsed)).toEqual({ offered: ["en-US"], fallback: "en-US" });
  expect(projectPublicSettings(parsed)).toEqual(projectPublicSettings(defaultProductSettings));

  for (const invalid of [
    { offered: [] },
    { offered: ["fr-FR"] },
    { offered: ["en-US", "en-US"] },
    { fallback: "fr-FR" },
    { offered: ["en-US"], fallback: "de-DE" },
    { offered: ["en-US"], extra: true },
  ]) {
    expect(deckLanguageOverridesSchema.safeParse(invalid).success).toBe(false);
    expect(productSettingsSchema.safeParse({ ...defaultProductSettings, deckLanguages: invalid }).success).toBe(
      false,
    );
  }

  expect(isOfferedDeckLanguage("en-US")).toBe(true);
  expect(isOfferedDeckLanguage("en-us")).toBe(false);
  expect(isOfferedDeckLanguage("fr-FR")).toBe(false);

  expect(resolveDeckLanguage("en-US")).toBe("en-US");
  expect(resolveDeckLanguage("en-us")).toBe("en-US");
  expect(resolveDeckLanguage("en")).toBe("en-US");
  expect(resolveDeckLanguage("fr-FR")).toBe("en-US");
  expect(resolveDeckLanguage("bad_locale!")).toBe("en-US");
  expect(resolveDeckLanguage(undefined)).toBe("en-US");
});
