import { z } from "zod";
import localizationDefaults from "../defaults/localization.json" with { type: "json" };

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

const localeTagSchema = z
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

const timeZoneSchema = z.string().trim().min(1).max(64).refine(isValidTimeZone, "Must be a valid IANA time zone.");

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
