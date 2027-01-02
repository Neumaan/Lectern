import { z } from "zod";
import productDefaults from "../defaults/product.json" with { type: "json" };
import {
  copyOverridesSchema,
  mergePublicContent,
  navigationOverridesSchema,
  signInOverridesSchema,
  uiLabelsOverridesSchema,
  type PublicContent,
} from "./content.ts";
import { featuresOverridesSchema, mergeFeatures, type PublicFeatures } from "./features.ts";
import { runtimeLimitsOverridesSchema } from "./limits.ts";
import {
  defaultMarketingSettings,
  marketingOverridesSchema,
  marketingSettingsSchema,
  visibleMarketingContent,
  type MarketingSettings,
} from "./marketing.ts";
import { billingCatalogFor, billingCatalogSchema } from "./plans.ts";
import { checkoutPollingSchema } from "./checkout-polling.ts";
import { onboardingOverridesSchema } from "./onboarding.ts";
import { defaultOnboardingCopy, onboardingCopyOverridesSchema, onboardingCopySchema } from "./onboarding-copy.ts";
import { creationCopyOverridesSchema, mergeCreationCopy } from "./creation-copy.ts";
import { brandingOverridesSchema, faviconUrlSchema, mergeBranding } from "./site.ts";
import {
  deckLanguageOverridesSchema,
  localizationOverridesSchema,
  mergeLocalization,
  type PublicLocalization,
} from "./locales.ts";
import {
  displayNameMaxLengthSchema,
  personalInstructionsMaxLengthSchema,
  rateLimitOverridesSchema,
} from "./policies.ts";
import {
  authorshipModeSchema,
  authorshipThemeSchema,
  defaultAuthorshipTheme,
  themeModeSchema,
  type ThemeMode,
} from "./ui.ts";

export const publicBrandingPath = "/public/branding";
export const SETTINGS_SCHEMA_VERSION = 1;
const appNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^<>]+$/u);
/** The current terms and privacy version that a new account accepts. Phase 14 publishes the first one. */
const termsVersionSchema = z.string().trim().min(1).max(64);
const themeOverridesSchema = z
  .object({
    defaultMode: themeModeSchema.optional(),
    light: authorshipModeSchema.partial().optional(),
    dark: authorshipModeSchema.partial().optional(),
  })
  .strict();

export const artifactTypeKeySchema = z.string().regex(/^[a-z][a-z0-9-]*$/u);
export const artifactTypeSchema = z
  .object({
    key: artifactTypeKeySchema,
    label: z.string().min(1),
    available: z.boolean(),
  })
  .strict();

export const publicArtifactTypeSchema = z
  .object({
    key: artifactTypeKeySchema,
    label: z.string().min(1),
  })
  .strict();

export const productSettingsSchema = z
  .object({
    appName: appNameSchema,
    artifactTypes: z.array(artifactTypeSchema).min(1),
    theme: themeOverridesSchema.optional(),
    navigation: navigationOverridesSchema.optional(),
    copy: copyOverridesSchema.optional(),
    signIn: signInOverridesSchema.optional(),
    uiLabels: uiLabelsOverridesSchema.optional(),
    features: featuresOverridesSchema.optional(),
    localization: localizationOverridesSchema.optional(),
    deckLanguages: deckLanguageOverridesSchema.optional(),
    personalInstructionsMaxLength: personalInstructionsMaxLengthSchema.optional(),
    displayNameMaxLength: displayNameMaxLengthSchema.optional(),
    limits: runtimeLimitsOverridesSchema.optional(),
    rateLimits: rateLimitOverridesSchema.optional(),
    branding: brandingOverridesSchema.optional(),
    termsVersion: termsVersionSchema.optional(),
    billing: billingCatalogSchema.optional(),
    marketing: marketingOverridesSchema.optional(),
    checkoutPolling: checkoutPollingSchema.optional(),
    onboarding: onboardingOverridesSchema.optional(),
    onboardingCopy: onboardingCopyOverridesSchema.optional(),
    creation: creationCopyOverridesSchema.optional(),
  })
  .strict()
  .refine(
    (settings) => new Set(settings.artifactTypes.map((item) => item.key)).size === settings.artifactTypes.length,
    "Artifact type keys must be unique.",
  )
  .refine(
    (settings) => {
      const key = settings.marketing?.recommendedPlan;
      return key == null || !settings.billing || settings.billing.plans.some((plan) => plan.key === key);
    },
    { path: ["marketing", "recommendedPlan"], message: "Choose a plan in the billing catalog." },
  );

export const publishedSettingsEnvelopeSchema = z
  .object({
    schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
    settingsVersion: z.number().int().min(0),
    settings: productSettingsSchema,
    publishedAt: z.iso.datetime(),
  })
  .strict();

export const publicSettingsSchema = z
  .object({
    appName: appNameSchema,
    artifactTypes: z.array(publicArtifactTypeSchema),
  })
  .strict();

export const publicThemeSchema = z.object({ theme: authorshipThemeSchema.optional() }).strict();
export const publicBrandingSchema = publicSettingsSchema
  .pick({ appName: true })
  .extend({ faviconUrl: faviconUrlSchema })
  .extend(publicThemeSchema.shape);

export type ArtifactType = z.infer<typeof artifactTypeSchema>;
export type PublicArtifactType = z.infer<typeof publicArtifactTypeSchema>;
export type ProductSettings = z.infer<typeof productSettingsSchema>;
export type PublicSettings = z.infer<typeof publicSettingsSchema>;
export type PublishedSettingsEnvelope = z.infer<typeof publishedSettingsEnvelopeSchema>;

export const defaultProductSettings: ProductSettings = productSettingsSchema.parse(productDefaults, {
  jitless: true,
});

type SettingsField = keyof ProductSettings;
const settingsFields: readonly SettingsField[] = productSettingsSchema.keyof().options;

/** The fields a candidate changes, in schema order. Every field is reviewed, because the list comes from the schema. */
export function changedSettingsFields(
  current: ProductSettings | undefined,
  candidate: ProductSettings,
): SettingsField[] {
  if (!current) return [...settingsFields];
  return settingsFields.filter((field) => JSON.stringify(current[field]) !== JSON.stringify(candidate[field]));
}

export function projectPublicSettings(settings: ProductSettings): PublicSettings {
  const features = mergeFeatures(settings.features);
  return publicSettingsSchema.parse({
    appName: settings.appName,
    artifactTypes: features.artifactCatalog
      ? settings.artifactTypes.filter((item) => item.available).map(({ key, label }) => ({ key, label }))
      : [],
  });
}

export function projectPublicTheme(settings: ProductSettings) {
  const features = mergeFeatures(settings.features);
  if (!features.themeSync || settings.theme === undefined) return {};
  return publicThemeSchema.parse({
    theme: {
      ...defaultAuthorshipTheme,
      defaultMode: settings.theme.defaultMode ?? defaultAuthorshipTheme.defaultMode,
      light: { ...defaultAuthorshipTheme.light, ...settings.theme.light },
      dark: { ...defaultAuthorshipTheme.dark, ...settings.theme.dark },
    },
  });
}

/** The theme mode an account starts with: the published theme's default mode when the theme is published. */
export function defaultThemeModeFor(settings: ProductSettings): ThemeMode {
  return projectPublicTheme(settings).theme?.defaultMode ?? defaultAuthorshipTheme.defaultMode;
}

export function projectPublicBranding(settings: ProductSettings) {
  return publicBrandingSchema.parse({
    appName: settings.appName,
    faviconUrl: mergeBranding(settings.branding).faviconUrl,
    ...projectPublicTheme(settings),
  });
}

type PlanAvailability = readonly { readonly key: string; readonly visible: boolean }[];

export function marketingSettingsFor(
  settings: ProductSettings,
  plans: PlanAvailability | undefined = settings.billing?.plans,
): MarketingSettings {
  const marketing = marketingSettingsSchema.parse(
    { ...defaultMarketingSettings, ...settings.marketing },
    { jitless: true },
  );
  if (!plans) return marketing;
  const available = plans.some((plan) => plan.visible && plan.key === marketing.recommendedPlan);
  return { ...marketing, recommendedPlan: available ? marketing.recommendedPlan : null };
}

export function projectPublicContent(settings: ProductSettings, plans?: PlanAvailability): PublicContent {
  const content = mergePublicContent({
    navigation: settings.navigation,
    copy: settings.copy,
    signIn: settings.signIn,
    uiLabels: settings.uiLabels,
  });
  return {
    ...content,
    ...(settings.marketing === undefined
      ? {}
      : { marketing: visibleMarketingContent(marketingSettingsFor(settings, plans)) }),
    ...(settings.checkoutPolling === undefined ? {} : { checkoutPolling: settings.checkoutPolling }),
    ...(settings.onboardingCopy === undefined
      ? {}
      : { onboardingCopy: onboardingCopySchema.parse({ ...defaultOnboardingCopy, ...settings.onboardingCopy }) }),
    ...(settings.creation === undefined ? {} : { creation: mergeCreationCopy(settings.creation) }),
    ...(settings.billing === undefined
      ? {}
      : {
          onboardingChoices: {
            plans: billingCatalogFor(settings)
              .plans.filter((plan) => plan.visible)
              .map(({ key, monthlyCredits, prices }) => ({
                key,
                monthlyCredits,
                prices: prices.map(({ intervalMonths, usdCents, taxIncluded }) => ({
                  intervalMonths,
                  usdCents,
                  taxIncluded,
                })),
              })),
          },
        }),
  };
}

export function projectPublicFeatures(settings: ProductSettings): PublicFeatures {
  return mergeFeatures(settings.features);
}

export function projectPublicLocalization(settings: ProductSettings): PublicLocalization {
  return mergeLocalization(settings.localization);
}
