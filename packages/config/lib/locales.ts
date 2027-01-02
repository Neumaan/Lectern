import { z } from "zod";
import localizationDefaults from "../defaults/localization.json" with { type: "json" };

export const dayMs = 86_400_000;
export const publicLocalizationPath = "/public/localization";

function isValidLocale(value: string): boolean {
  try {
    return Intl.getCanonicalLocales(value).length === 1;
  } catch {
    return false;
  }
}

const supportedCurrencies = new Set(Intl.supportedValuesOf("currency"));

function isValidCurrency(value: string): boolean {
  return supportedCurrencies.has(value);
}

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const localeTagSchema = z
  .string()
  .trim()
  .min(2)
  .max(35)
  .regex(/^[A-Za-z0-9-]+$/u)
  .refine(isValidLocale, "Must be a valid BCP 47 locale tag.");

const currencyCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/u)
  .refine(isValidCurrency, "Must be a valid ISO 4217 currency code.");

export const timeZoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, "Must be a valid IANA time zone.");

/** Deck languages whose editing and export checks have passed. */
export const verifiedDeckLanguages = ["en-US"] as const;
export const deckLanguageSchema = z.enum(verifiedDeckLanguages);
export type DeckLanguage = z.infer<typeof deckLanguageSchema>;

export const deckLanguageSettingsSchema = z
  .strictObject({
    offered: z
      .array(deckLanguageSchema)
      .min(1)
      .refine((items) => new Set(items).size === items.length, "Offered deck languages must be unique."),
    fallback: deckLanguageSchema,
  })
  .refine(
    (settings) => settings.offered.includes(settings.fallback),
    "Fallback deck language must be in the offered list.",
  );

export type DeckLanguageSettings = z.infer<typeof deckLanguageSettingsSchema>;

export const defaultDeckLanguages: Readonly<DeckLanguageSettings> = deckLanguageSettingsSchema.parse({
  offered: ["en-US"],
  fallback: "en-US",
});

export const deckLanguageOverridesSchema = z
  .strictObject({
    offered: z.array(deckLanguageSchema).min(1).optional(),
    fallback: deckLanguageSchema.optional(),
  })
  .refine(
    (overrides) =>
      deckLanguageSettingsSchema.safeParse({
        offered: overrides.offered ?? defaultDeckLanguages.offered,
        fallback: overrides.fallback ?? defaultDeckLanguages.fallback,
      }).success,
    "Offered deck languages must be unique and include the fallback language.",
  );

export type DeckLanguageOverrides = z.infer<typeof deckLanguageOverridesSchema>;

export function deckLanguagesFor(settings: {
  deckLanguages?: DeckLanguageOverrides | undefined;
}): DeckLanguageSettings {
  const overrides = settings.deckLanguages;
  if (!overrides) return { offered: [...defaultDeckLanguages.offered], fallback: defaultDeckLanguages.fallback };
  return deckLanguageSettingsSchema.parse({
    offered: overrides.offered ?? defaultDeckLanguages.offered,
    fallback: overrides.fallback ?? defaultDeckLanguages.fallback,
  });
}

export function isOfferedDeckLanguage(
  language: string,
  settings: DeckLanguageSettings = defaultDeckLanguages,
): language is DeckLanguage {
  return settings.offered.some((offered) => offered === language);
}

/** Matches a browser language tag against the offered list, otherwise returns the configured fallback. */
export function resolveDeckLanguage(
  browserLanguage: string | undefined,
  settings: DeckLanguageSettings = defaultDeckLanguages,
): DeckLanguage {
  if (browserLanguage !== undefined) {
    let canonical: string | undefined;
    try {
      [canonical] = Intl.getCanonicalLocales(browserLanguage);
    } catch {
      canonical = undefined;
    }
    if (canonical !== undefined) {
      const exact = settings.offered.find((tag) => tag.toLowerCase() === canonical.toLowerCase());
      if (exact !== undefined) return exact;
      const base = canonical.split("-", 1)[0]?.toLowerCase();
      const byBase = settings.offered.find((tag) => tag.split("-", 1)[0]?.toLowerCase() === base);
      if (byBase !== undefined) return byBase;
    }
  }
  return settings.fallback;
}

export const textDirectionSchema = z.enum(["ltr", "rtl"]);
const dateTimeStyleSchema = z.enum(["full", "long", "medium", "short"]);

export const publicLocalizationSchema = z
  .object({
    locale: localeTagSchema,
    direction: textDirectionSchema,
    currency: currencyCodeSchema,
    timeZone: timeZoneSchema,
    defaultArtifactLanguage: localeTagSchema,
    dateStyle: dateTimeStyleSchema,
    timeStyle: dateTimeStyleSchema,
  })
  .strict();

export const localizationOverridesSchema = publicLocalizationSchema.partial();

export type TextDirection = z.infer<typeof textDirectionSchema>;
export type PublicLocalization = z.infer<typeof publicLocalizationSchema>;
export type LocalizationOverrides = z.infer<typeof localizationOverridesSchema>;

export const defaultLocalization: PublicLocalization = publicLocalizationSchema.parse(localizationDefaults, {
  jitless: true,
});

export function mergeLocalization(overrides?: {
  [K in keyof PublicLocalization]?: PublicLocalization[K] | undefined;
}): PublicLocalization {
  if (!overrides) return defaultLocalization;
  return publicLocalizationSchema.parse({ ...defaultLocalization, ...overrides });
}

export function formatNumber(value: number, localization: PublicLocalization = defaultLocalization): string {
  return new Intl.NumberFormat(localization.locale).format(value);
}

export function formatCurrency(
  minorUnits: number,
  localization: PublicLocalization = defaultLocalization,
): string {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new RangeError("Currency amounts must be integer minor units.");
  }
  const formatter = new Intl.NumberFormat(localization.locale, {
    style: "currency",
    currency: localization.currency,
  });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(minorUnits / 10 ** fractionDigits);
}

export function formatDateTime(
  value: Date | number | string,
  localization: PublicLocalization = defaultLocalization,
): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(localization.locale, {
    timeZone: localization.timeZone,
    dateStyle: localization.dateStyle,
    timeStyle: localization.timeStyle,
  }).format(date);
}

/** A day on the calendar, with a one-based month. It names no instant, so it has no time zone. */
export type CalendarDay = { year: number; month: number; day: number };

/** Formats a calendar day with the configured locale and date style. The configured time zone can never move the day. */
export function formatCalendarDate(
  { year, month, day }: CalendarDay,
  localization: PublicLocalization = defaultLocalization,
): string {
  return new Intl.DateTimeFormat(localization.locale, {
    timeZone: "UTC",
    dateStyle: localization.dateStyle,
  }).format(Date.UTC(year, month - 1, day));
}
